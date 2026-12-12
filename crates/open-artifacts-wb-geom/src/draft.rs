//! Pencil washes and pressure outlines on a premultiplied patch of a drawing.
//! Each pass follows the long axis of the shape. Neighboring bands vary in
//! width, position and pressure, with a second set of strokes crossing them.

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::wasm_bindgen;

fn grain(x: i32, y: i32, salt: u32) -> f32 {
    let bits = (x as u32).wrapping_mul(0x9e37_79b1)
        ^ (y as u32).rotate_left(13).wrapping_mul(0x1b87_3593)
        ^ salt;
    let mixed = (bits ^ (bits >> 15)).wrapping_mul(0xb529_7a4d);
    (mixed >> 16) as f32 / 65535.0 - 0.5
}

// Tilt the side of the lead differently on each return sweep. The bend
// depends on progress along the whole shape, so it scales with the drawing.
fn pass(progress: f32, across: f32, salt: u32) -> f32 {
    let curve = progress * progress * (0.65 + grain(4, 7, salt));
    let sweep = progress * (1.0 - progress.abs()) * (1.0 + grain(8, 3, salt));
    let across = across - curve + sweep;
    let nearest = across.round() as i32;
    let mut load = 0.0_f32;
    for i in nearest - 1..=nearest + 1 {
        let drift = grain(i, 0, salt);
        let lean = grain(i, 1, salt);
        let bow = grain(i, 2, salt);
        let weight = grain(i, 3, salt);
        let centre = i as f32 + drift * 0.38 + progress * (lean * 0.7 + progress * bow * 0.85);
        let offset = across - centre;
        let width = 0.46 + weight * 0.22 + lean * progress * 0.18;
        let edge = ((width - offset.abs()) * 12.0 + 0.5).clamp(0.0, 1.0);
        if edge > 0.0 {
            let fibre = grain((offset * 32.0).floor() as i32, i, salt ^ 0x51cd);
            let strength = 0.74 + 0.32 * weight + 0.13 * fibre + 0.22 * drift * progress;
            load += (1.0 - load) * edge * strength.min(1.0);
        }
    }
    load
}

fn hatching(along: f32, across: f32, progress: f32, seed: u32) -> f32 {
    let first = pass(progress, across, seed);
    let second = pass(progress, (across - along * 0.25) * 1.28, seed ^ 0xa121);
    first + (1.0 - first) * second * 0.4
}

/// The source mask is tightly packed. Output slices start at the patch's
/// top left and retain the parent surface's stride. An empty under-plane
/// means there is no layer below to update.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
#[allow(clippy::too_many_arguments)]
pub fn draft_paint(
    layout: &[u32],
    settings: &[f32],
    coverage: &[f32],
    pigment: &[f32],
    red: &mut [f32],
    green: &mut [f32],
    blue: &mut [f32],
    alpha: &mut [f32],
    rest: &mut [f32],
    pale: &mut [f32],
    rim: &mut [f32],
) -> bool {
    let &[wide, tall, stride, seed, line] = layout else {
        return false;
    };
    let &[r, g, b, opacity, dx, dy, spacing, dark] = settings else {
        return false;
    };
    if wide == 0
        || tall == 0
        || wide > stride
        || spacing <= 0.0
        || settings.iter().any(|v| !v.is_finite())
    {
        return false;
    }
    let (w, h, pitch) = (wide as usize, tall as usize, stride as usize);
    let Some(size) = (h - 1).checked_mul(pitch).and_then(|n| n.checked_add(w)) else {
        return false;
    };
    if [red.len(), green.len(), blue.len(), alpha.len()]
        .iter()
        .any(|&n| n < size)
        || [rest.len(), pale.len(), rim.len()]
            .iter()
            .any(|&n| n > 0 && n < size)
        || coverage.len() < w * h
        || pigment.len() < w * h
    {
        return false;
    }
    let paper = if dark > 0.5 { 0.1 } else { 1.0 };
    let hatch = line == 0 && spacing >= 1.2;
    let solid = opacity >= 0.9 && line == 0;
    let length = (dx.abs() * w as f32 + dy.abs() * h as f32).max(1.);
    let pitch_px = spacing * 1.27;
    for y in 0..h {
        for x in 0..w {
            let src = y * w + x;
            if coverage[src] <= 0.0 {
                continue;
            }
            let dst = y * pitch + x;
            let tooth = grain(x as i32, y as i32, seed);
            let pressure = if line != 0 {
                let deposit = pigment[src] / coverage[src].max(0.001);
                0.88 + 0.12 * deposit + 0.08 * tooth
            } else if hatch {
                let u = x as f32 - 0.5 * w as f32;
                let v = y as f32 - 0.5 * h as f32;
                let along = u * dx + v * dy;
                let across = v * dx - u * dy;
                let progress = 2.0 * along / length;
                let inside = (pigment[src] / spacing).clamp(0.0, 1.0);
                let load = hatching(along / pitch_px, across / pitch_px, progress, seed);
                0.05 + load * (0.86 + inside * 0.18) + 0.05 * tooth
            } else {
                1.0
            }
            .clamp(0.0, 1.0);
            let ink = coverage[src] * opacity;
            let amount = if solid { ink } else { ink * pressure };
            let keep = 1.0 - amount;
            let base = if solid {
                ink * paper * (1.0 - pressure)
            } else {
                0.0
            };
            let dye = ink * pressure;
            red[dst] = red[dst] * keep + r * dye + base;
            green[dst] = green[dst] * keep + g * dye + base;
            blue[dst] = blue[dst] * keep + b * dye + base;
            alpha[dst] = alpha[dst] * keep + amount;
            if !rest.is_empty() {
                rest[dst] *= keep;
            }
            if !pale.is_empty() {
                pale[dst] *= keep;
            }
            if !rim.is_empty() {
                rim[dst] *= keep;
            }
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pencil_load_changes_along_a_sweep_and_is_repeatable() {
        let row = |seed| {
            (0..128)
                .map(|index| {
                    let across = index as f32 / 16.0 - 4.0;
                    (pass(-0.75, across, seed), pass(0.75, across, seed))
                })
                .collect::<Vec<_>>()
        };
        let strokes = row(17);
        assert_eq!(strokes, row(17));
        assert_ne!(strokes, row(18));
        assert!(
            strokes
                .iter()
                .any(|(left, right)| (left - right).abs() > 0.4)
        );
        assert!(
            strokes
                .iter()
                .all(|(left, right)| (0.0..=1.0).contains(left) && (0.0..=1.0).contains(right))
        );
    }

    #[test]
    fn visible_cells_only_and_row_padding_is_untouched() {
        let mut red = [0.0; 5];
        let mut alpha = [0.0; 5];
        let mut rest = [1.0; 5];
        assert!(draft_paint(
            &[2, 2, 3, 14, 0],
            &[1.0, 0.2, 0.4, 1.0, 1.0, 0.0, 0.8, 0.0],
            &[1.0, 0.0, 1.0, 0.5],
            &[1.0; 4],
            &mut red,
            &mut [0.0; 5],
            &mut [0.0; 5],
            &mut alpha,
            &mut rest,
            &mut [],
            &mut []
        ));
        assert_eq!(red, [1.0, 0.0, 0.0, 1.0, 0.5]);
        assert_eq!(alpha, red);
        assert_eq!(rest, [0.0, 1.0, 1.0, 0.0, 0.5]);
    }

    #[test]
    fn short_output_is_refused_before_writing() {
        let mut red = [0.5; 3];
        assert!(!draft_paint(
            &[2, 2, 3, 14, 0],
            &[1.0; 8],
            &[1.0; 4],
            &[1.0; 4],
            &mut red,
            &mut [0.0; 5],
            &mut [0.0; 5],
            &mut [0.0; 5],
            &mut [],
            &mut [],
            &mut []
        ));
        assert_eq!(red, [0.5; 3]);
    }
}
