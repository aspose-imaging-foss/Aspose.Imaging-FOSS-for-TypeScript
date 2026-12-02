using System;
using System.Collections.Generic;
using Aspose.Imaging.Foss;
using static Aspose.Imaging.Foss.Tests.SampleImages;

var seeds = new[] {
    Png(80, 60), Jpeg(81, 61), Gif(82, 62), Bmp(83, -63), BmpCore(24, 32),
    WebPLossless(84, 64), Ico(32, 32), TiffWithPages(85, 65, 8, 2), Psd(86, 66),
    Emf(87, 67), Wmf(88, 68), DicomWithPixelInfo(89, 69, 16), DjVu(90, 70),
    Avif(91, 71), Heic(92, 72), Heif("mif1", new[] { "avif" }, new[] { (12u, 9u) })
};
var seen = new HashSet<string>();
void Emit(byte[] bytes)
{
    var encoded = Convert.ToBase64String(bytes);
    if (seen.Add(encoded))
        Console.WriteLine($"{ImageProbe.DetectFormat(bytes).ToString().ToUpperInvariant()},{encoded}");
}

foreach (var sample in seeds)
{
    // Cap the input to one byte beyond the C# detection window.
    var header = sample[..Math.Min(sample.Length, 133)];
    for (int n = 0; n <= header.Length; n++) Emit(header[..n]);
    for (int i = 0; i < header.Length; i++)
    {
        var changed = (byte[])header.Clone();
        changed[i] ^= 0xff;
        Emit(changed);
    }
    // An overlapping DICOM marker tests handler priority.
    var overlap = new byte[132];
    Array.Copy(header, overlap, Math.Min(header.Length, 128));
    "DICM"u8.CopyTo(overlap.AsSpan(128));
    Emit(overlap);
}
