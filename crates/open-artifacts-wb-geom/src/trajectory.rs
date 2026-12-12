//! The path of a brush tip, including its changing contact radius.
//! Resample position and contact together, so density does not depend on
//! pointer event frequency or the zoom at which a stroke is replayed.

type Point = [f64; 3];

fn lerp(a: Point, b: Point, fraction: f64) -> Point {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * fraction)
}

fn distance(a: Point, b: Point) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}

const MAX_VERTICES: usize = 65536;

/// Input is packed x,y in board units. Output is packed x,y,radius factor in pixels.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn wb_tip_path(
    points: &[f64],
    pressure: &[f64],
    x: f64,
    y: f64,
    scale: f64,
    spacing: f64,
) -> Vec<f64> {
    if points.len() < 2
        || points.len() > MAX_VERTICES * 2
        || ![x, y, scale, spacing].iter().all(|v| v.is_finite())
        || scale <= 0.0
        || spacing <= 0.0
    {
        return vec![];
    }
    let mut input = Vec::with_capacity(points.len() / 2);
    for (i, coords) in points.chunks_exact(2).enumerate() {
        let radius = pressure
            .get(i)
            .copied()
            .filter(|v| v.is_finite())
            .unwrap_or(1.0);
        let next = [
            (coords[0] - x) * scale,
            (coords[1] - y) * scale,
            radius.clamp(0.25, 1.4),
        ];
        if !next[0].is_finite() || !next[1].is_finite() {
            return vec![];
        }
        input.push(next);
    }
    let mut path = vec![input[0]];
    let mut anchor = input[0];
    let mut length = 0.0;
    for (i, &bend) in input.iter().enumerate().skip(1) {
        let end = input.get(i + 1).map_or(bend, |&p| lerp(bend, p, 0.5));
        let deviation = distance(bend, lerp(anchor, end, 0.5));
        let samples = ((deviation / (0.2 * scale)).sqrt().ceil() as usize).clamp(1, 16);
        for j in 1..=samples {
            let t = j as f64 / samples as f64;
            let point = lerp(lerp(anchor, bend, t), lerp(bend, end, t), t);
            let previous = *path.last().unwrap();
            let segment = distance(previous, point);
            if segment > 0.0 {
                length += segment;
                path.push(point);
            } else if point[2] != previous[2] {
                path.last_mut().unwrap()[2] = point[2];
            }
        }
        anchor = end;
    }
    if !length.is_finite() {
        return vec![];
    }
    // Raise the spacing on very long paths instead of losing their tails.
    let stride = spacing.max(length / (MAX_VERTICES - 2) as f64);
    let mut out = Vec::with_capacity(3 * (2 + (length / stride) as usize));
    out.extend(path[0]);
    let mut at = stride;
    for pair in path.windows(2) {
        let d = distance(pair[0], pair[1]);
        while at <= d && out.len() < (MAX_VERTICES - 1) * 3 {
            out.extend(lerp(pair[0], pair[1], at / d));
            at += stride;
        }
        at -= d;
    }
    if path.len() > 1 {
        if at >= stride * 0.7 && out.len() > 3 {
            out.truncate(out.len() - 3);
        }
        out.extend(*path.last().unwrap());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn joins_positions_and_contact_in_the_same_space() {
        let samples = wb_tip_path(&[1., 4., 5., 4.], &[0.5, 1.], 1., 3., 2., 2.);
        assert_eq!(&samples[..3], &[0., 2., 0.5]);
        assert_eq!(&samples[samples.len() - 3..], &[8., 2., 1.]);
        assert!(
            samples
                .chunks_exact(3)
                .all(|p| (p[2] - 0.5 - p[0] / 16.).abs() < 1e-8)
        );
    }
    #[test]
    fn handles_taps_and_rejects_nonfinite_points() {
        assert_eq!(
            wb_tip_path(&[1., 4., 1., 4.], &[], 0., 0., 1., 2.),
            [1., 4., 1.]
        );
        assert!(wb_tip_path(&[f64::NAN, 0.], &[], 0., 0., 1., 2.).is_empty());
    }
    #[test]
    fn bounds_the_cost_of_an_extreme_zoom() {
        let out = wb_tip_path(&[0., 0., 200000., 0.], &[], 0., 0., 100., 1.);
        assert!(out.len() <= MAX_VERTICES * 3);
        assert_eq!(out[out.len() - 3], 20000000.);
    }
}
