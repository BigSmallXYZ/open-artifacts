//! Convert the nib's coverage and deposited paint into a textured stroke.
//! Each worker holds one wrapping paper sample. All positions are relative
//! to the stroke, so moving a mark or splitting a tile leaves the grain fixed.

use std::sync::OnceLock;

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::wasm_bindgen;

const SIDE: usize = 256;
static CLOUD: OnceLock<Box<[f32]>> = OnceLock::new();

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn pigment_paper(cloud: &[f32]) -> bool {
    if cloud.len() != SIDE * SIDE {
        return false;
    }
    CLOUD.get_or_init(|| cloud.into());
    true
}

pub(crate) fn cloud_texture() -> &'static [f32] {
    CLOUD.get().map_or(&[], |tile| tile.as_ref())
}

/// Bilinear sampling with wraparound, including strokes left of or above the origin.
pub(crate) fn sample_noise(tile: &[f32], x: f64, y: f64) -> f64 {
    if tile.len() != SIDE * SIDE {
        return 0.0;
    }
    let (x0, y0) = (x.floor(), y.floor());
    let (u, v) = (x - x0, y - y0);
    let left = (x0 as i64 as usize) & (SIDE - 1);
    let top = (y0 as i64 as usize) & (SIDE - 1);
    let right = (left + 1) & (SIDE - 1);
    let bottom = (top + 1) & (SIDE - 1);
    let a = tile[top * SIDE + left] as f64;
    let b = tile[top * SIDE + right] as f64;
    let c = tile[bottom * SIDE + left] as f64;
    let d = tile[bottom * SIDE + right] as f64;
    a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/// The same clamping and tie rule as a canvas ImageData channel.
fn byte(value: f64) -> u8 {
    value.round_ties_even() as u8
}

#[derive(Clone, Copy)]
struct Pigment {
    opacity: f64,
    grain: f64,
    edge: f64,
    limit: f64,
}

// Ordered as pencil, marker and watercolor in the board's wet brush list.
const PIGMENTS: [Pigment; 3] = [
    Pigment {
        opacity: 0.66,
        grain: 0.45,
        edge: 0.,
        limit: 0.94,
    },
    Pigment {
        opacity: 0.86,
        grain: 0.60,
        edge: 0.,
        limit: 0.90,
    },
    Pigment {
        opacity: 0.36,
        grain: 0.40,
        edge: 0.42,
        limit: 0.78,
    },
];

fn dimensions(wide: f64, tall: f64, max_side: usize) -> Option<(usize, usize)> {
    let (w, h) = (wide as usize, tall as usize);
    (w > 0 && h > 0 && w <= max_side && h <= max_side && w as f64 == wide && h as f64 == tall)
        .then_some((w, h))
}

/// Arguments after the two planes: width, height, paper origin x/y, scale,
/// brush index, ink RGB, dark. Returns straight alpha for one 128px tile.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn pigment_tile(strength: &[f32], cover: &[f32], parameters: &[f64]) -> Vec<u8> {
    let &[wide, tall, x, y, scale, brush, red, green, blue, dark] = parameters else {
        return Vec::new();
    };
    let Some((width, height)) = dimensions(wide, tall, 128) else {
        return Vec::new();
    };
    let Some(&pigment) = PIGMENTS.get(brush as usize) else {
        return Vec::new();
    };
    let length = width * height;
    if strength.len() != length
        || cover.len() != length
        || scale <= 0.
        || !scale.is_finite()
        || brush < 0.
        || brush.fract() != 0.
    {
        return Vec::new();
    }

    let cloud = cloud_texture();
    let frequency = 0.05 / scale;
    let opacity = if dark == 0. { 1. } else { 0.95 };
    let color = [byte(red), byte(green), byte(blue)];
    let mut rgba = vec![0u8; 4 * length];
    for (i, pixel) in rgba.chunks_exact_mut(4).enumerate() {
        let coverage = f64::from(cover[i]);
        if coverage <= 0.002 {
            continue;
        }
        // The run carries pressure through coverage and the amount of
        // paint already laid. Preserve dry gaps where the tooth broke it up.
        let load = f64::from(strength[i]) / coverage;
        let mut body = pigment.opacity + pigment.grain * (load - 1.);
        if pigment.edge > 0. {
            let u = (x + (i % width) as f64) * frequency;
            let v = (y + (i / width) as f64) * frequency;
            body += 0.11 * sample_noise(cloud, u, v);
        }
        // Pigment pools at the wet edge, peaking at half coverage.
        let rim = pigment.edge * 4. * coverage * (1. - coverage);
        let alpha = (coverage * body + rim).min(pigment.limit) * opacity;
        if alpha > 0. {
            pixel[..3].copy_from_slice(&color);
            pixel[3] = byte(alpha * 255.);
        }
    }
    rgba
}

#[derive(Clone, Copy)]
struct Wash {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    cols: usize,
    rows: usize,
    rgb: [f64; 3],
}

impl Wash {
    fn read(geometry: &[f64]) -> Option<Self> {
        let &[x, y, width, height, wide, tall, red, green, blue] = geometry else {
            return None;
        };
        let (cols, rows) = dimensions(wide, tall, 640)?;
        if width <= 0. || height <= 0. || !geometry.iter().all(|n| n.is_finite()) {
            return None;
        }
        Some(Self {
            x,
            y,
            width,
            height,
            cols,
            rows,
            rgb: [red, green, blue],
        })
    }

    fn at(self, x: f64, y: f64, moisture: &[f32]) -> f64 {
        let col = ((x - self.x) * self.cols as f64 / self.width).floor();
        let row = ((y - self.y) * self.rows as f64 / self.height).floor();
        if col < 0. || col >= self.cols as f64 || row < 0. || row >= self.rows as f64 {
            return 0.;
        }
        f64::from(moisture[row as usize * self.cols + col as usize])
    }
}

/// Average along one axis while transposing. Two passes restore the
/// original orientation. The window includes dry paper outside the crop.
fn spread(src: &[f32], dest: &mut [f32], width: usize, height: usize, radius: usize) {
    let span = (radius * 2 + 1) as f64;
    for (row, line) in src.chunks_exact(width).enumerate() {
        let mut sum: f64 = line.iter().take(radius).map(|v| f64::from(*v)).sum();
        for col in 0..width {
            if col + radius < width {
                sum += f64::from(line[col + radius]);
            }
            if col > radius {
                sum -= f64::from(line[col - radius - 1]);
            }
            dest[col * height + row] = (sum / span) as f32;
        }
    }
}

/// The wash descriptors are [board x, y, width, height, columns, rows, R, G, B].
/// Turns the copy in pixels into a transient bloom and returns the moisture
/// available for a subsequent stroke. The saved stroke stays untouched.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn watercolor_bloom(
    pixels: &mut [u8],
    area: &[f64],
    previous: &[f64],
    moisture: &[f32],
    half_width: f64,
) -> Vec<f32> {
    let Some(sheet) = Wash::read(area) else {
        return Vec::new();
    };
    let (w, h) = (sheet.cols, sheet.rows);
    if pixels.len() != 4 * w * h || !half_width.is_finite() {
        return Vec::new();
    }
    let prior = Wash::read(previous).filter(|p| p.cols * p.rows == moisture.len());
    let radius = (half_width * w as f64 * 0.22 / sheet.width)
        .round()
        .clamp(1., 6.) as usize;
    let mut wet: Vec<f32> = pixels
        .chunks_exact(4)
        .map(|pixel| f32::from(pixel[3]) / 255.)
        .collect();
    let mut scratch = vec![0.; w * h];
    spread(&wet, &mut scratch, w, h, radius);
    spread(&scratch, &mut wet, h, w, radius);
    for (index, pixel) in pixels.chunks_exact_mut(4).enumerate() {
        let water = f64::from(wet[index]);
        if water < 0.003 {
            pixel[3] = 0;
            continue;
        }
        let mut color = sheet.rgb;
        let mut contact = 0.;
        if let Some(first) = prior {
            // The two strokes may have been made at different zoom levels.
            let x = sheet.x + ((index % w) as f64 + 0.5) * sheet.width / w as f64;
            let y = sheet.y + ((index / w) as f64 + 0.5) * sheet.height / h as f64;
            contact = first.at(x, y, moisture);
            let fraction = contact / (water + contact);
            for (fresh, old) in color.iter_mut().zip(first.rgb) {
                *fresh += (old - *fresh) * fraction;
            }
        }
        let rim = water * (1. - f64::from(pixel[3]) / 255.);
        pixel[..3].copy_from_slice(&color.map(byte));
        pixel[3] = byte(255. * (rim + water.min(contact) * 0.65));
    }
    wet
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_wraps_on_both_axes() {
        let mut texture = vec![0.; SIDE * SIDE];
        texture[0] = 1.;
        texture[SIDE - 1] = 3.;
        assert_eq!(sample_noise(&texture, -0.5, -0.5), 1.);
        assert_eq!(sample_noise(&texture, 255.5, 255.5), 1.);
    }

    #[test]
    fn dry_gaps_remain_clear_and_wet_edges_collect_ink() {
        let params = [4., 1., 20., -3., 1., 2., 11., 44., 88., 0.];
        let cover = [0., 0.5, 1., 1.];
        let pixels = pigment_tile(&[0., 0.5, 1., 0.65], &cover, &params);
        assert_eq!(pixels[0..4], [0; 4]);
        assert_eq!(pixels[4..7], [11, 44, 88]);
        assert!(pixels[7] > pixels[11]);
        assert!(pixels[11] > pixels[15]);
    }

    #[test]
    fn wet_edge_does_not_consume_a_second_pass_outside_the_wash() {
        let area = [0., 0., 10., 10., 5., 5., 200., 0., 10.];
        let mut pixels = vec![0u8; 100];
        pixels[51] = 255;
        let wet = watercolor_bloom(&mut pixels, &area, &[], &[], 4.);
        assert!((wet.iter().sum::<f32>() - 1.).abs() < 0.00001);
        assert_eq!(pixels[51], 0);
        assert!(pixels[47] > 0);
        let next = [4., 0., 10., 10., 5., 5., 0., 200., 10.];
        let mut overlay = vec![0u8; 100];
        overlay[51] = 255;
        watercolor_bloom(&mut overlay, &next, &area, &wet, 4.);
        assert_eq!(overlay[44..47], [100, 100, 10]);
        assert_eq!(overlay[52..55], [0, 200, 10]);
        assert!(overlay[47] > overlay[55]);
    }

    #[test]
    fn rejects_bad_shapes_without_writing() {
        assert!(pigment_tile(&[], &[], &[1.; 10]).is_empty());
        let mut pixels = [255u8; 4];
        let invalid = [0., 0., 10., 10., 2., f64::INFINITY, 200., 0., 10.];
        assert!(watercolor_bloom(&mut pixels, &invalid, &[], &[], 1.).is_empty());
        assert_eq!(pixels, [255; 4]);
    }
}
