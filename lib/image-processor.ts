import sharp from 'sharp';
import path from 'path';

export async function processNewsImage(imageUrl: string): Promise<Buffer> {
  // 1. تحميل صورة الخبر الأصلية من رابطها
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error('تعذر تحميل صورة الخبر الأصلية');
  }

  const arrayBuffer = await response.arrayBuffer();
  const originalBuffer = Buffer.from(arrayBuffer);

  // 2. قص الصورة وتوحيد مقاسها (1200x675) مع التركيز على المنتصف
  const croppedImage = await sharp(originalBuffer)
    .resize(1200, 675, {
      fit: 'cover',
      position: 'centre',
    })
    .jpeg({ quality: 85 })
    .toBuffer();

  // 3. تجهيز شعار الموقع من مجلد public/watermark-logo.png
  const logoPath = path.join(process.cwd(), 'public', 'watermark-logo.png');
  const resizedLogo = await sharp(logoPath)
    .resize({ width: 190 })
    .toBuffer();

  // 4. وضع الشعار في أسفل يمين الصورة بهوامش مريحة
  const finalImage = await sharp(croppedImage)
    .composite([
      {
        input: resizedLogo,
        gravity: 'southeast',
        left: 980,
        top: 600,
      },
    ])
    .jpeg({ quality: 85 })
    .toBuffer();

  return finalImage;
}