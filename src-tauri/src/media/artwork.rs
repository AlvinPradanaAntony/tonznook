use base64::{Engine, engine::general_purpose::STANDARD};
use windows::Win32::Graphics::Imaging::*;
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
use windows::core::*;

use super::Artwork;

pub(super) fn decode_bytes(bytes: &[u8], limit: u32) -> Result<Artwork> {
    // All WIC objects remain on the media worker. The backing stream borrows bytes.
    let (width, height, pixels) = unsafe {
        let factory: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let stream = factory.CreateStream()?;
        stream.InitializeFromMemory(bytes)?;
        let decoder = factory.CreateDecoderFromStream(
            &stream,
            std::ptr::null(),
            WICDecodeMetadataCacheOnDemand,
        )?;
        let frame: IWICBitmapSource = decoder.GetFrame(0)?.cast()?;
        let (mut width, mut height) = (0, 0);
        frame.GetSize(&mut width, &mut height)?;
        if width == 0 || height == 0 || u64::from(width) * u64::from(height) > 100_000_000 {
            return Err(Error::new(
                windows::Win32::Foundation::E_FAIL,
                "Invalid artwork dimensions",
            ));
        }
        let scale = (f64::from(limit) / f64::from(width.max(height))).min(1.0);
        let width = (f64::from(width) * scale).round().max(1.0) as u32;
        let height = (f64::from(height) * scale).round().max(1.0) as u32;
        let scaler = factory.CreateBitmapScaler()?;
        scaler.Initialize(&frame, width, height, WICBitmapInterpolationModeFant)?;
        let converter = factory.CreateFormatConverter()?;
        converter.Initialize(
            &scaler,
            &GUID_WICPixelFormat32bppRGBA,
            WICBitmapDitherTypeNone,
            None::<&IWICPalette>,
            0.0,
            WICBitmapPaletteTypeMedianCut,
        )?;
        let mut pixels = vec![0; (width * height * 4) as usize];
        converter.CopyPixels(std::ptr::null(), width * 4, &mut pixels)?;
        (width, height, pixels)
    };
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder
        .write_header()
        .and_then(|mut writer| writer.write_image_data(&pixels))
        .map_err(|e| Error::new(windows::Win32::Foundation::E_FAIL, e.to_string()))?;
    Ok(Artwork {
        url: format!("data:image/png;base64,{}", STANDARD.encode(bytes)),
        accent: accent(&pixels),
    })
}

// Adapted from Oyenza Studio's ImageData::accent_color (MIT).
fn accent(pixels: &[u8]) -> String {
    let mut sum = [0.0_f32; 3];
    let mut count = 0;
    let mut best = [0.0; 3];
    let mut best_score = 0.0_f32;
    for pixel in pixels
        .as_chunks::<4>()
        .0
        .iter()
        .step_by((pixels.len() / 8192).max(1))
    {
        if pixel[3] <= 127 {
            continue;
        }
        let rgb = [pixel[0], pixel[1], pixel[2]].map(|channel| f32::from(channel) / 255.0);
        let max = rgb.into_iter().fold(0.0_f32, f32::max);
        let min = rgb.into_iter().fold(1.0_f32, f32::min);
        let score = (max - min) * max;
        if score > best_score {
            best_score = score;
            best = rgb;
        }
        for (total, channel) in sum.iter_mut().zip(rgb) {
            *total += channel;
        }
        count += 1;
    }
    let rgb = if best_score > 0.2 {
        best
    } else if count > 0 {
        sum.map(|channel| channel / count as f32)
    } else {
        return "#0a84ff".into();
    };
    let [r, g, b] = rgb;
    let luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let rgb = if luminance < 0.30 {
        let blend = (0.30 - luminance) / (1.0 - luminance);
        rgb.map(|channel| channel + (1.0 - channel) * blend)
    } else if luminance > 0.85 {
        rgb.map(|channel| channel * 0.85)
    } else {
        rgb
    };
    let [r, g, b] = rgb.map(|channel| (channel * 255.0).round() as u8);
    format!("#{r:02x}{g:02x}{b:02x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accent_prefers_vivid_art_and_preserves_contrast() {
        assert_eq!(accent(&[64, 64, 64, 255, 0, 255, 0, 255]), "#00ff00");
        assert_eq!(accent(&[0, 0, 0, 255]), "#4d4d4d");
        assert_eq!(accent(&[255, 0, 0, 0]), "#0a84ff");
    }
}
