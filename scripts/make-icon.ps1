param(
  [string]$OutputDirectory = (Join-Path $PSScriptRoot "..\build")
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$output = [System.IO.Path]::GetFullPath($OutputDirectory)
[System.IO.Directory]::CreateDirectory($output) | Out-Null

function New-RoundedRectanglePath {
  param(
    [single]$X,
    [single]$Y,
    [single]$Width,
    [single]$Height,
    [single]$Radius
  )

  $diameter = $Radius * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($X, $Y, $diameter, $diameter, 180, 90)
  $path.AddArc($X + $Width - $diameter, $Y, $diameter, $diameter, 270, 90)
  $path.AddArc($X + $Width - $diameter, $Y + $Height - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($X, $Y + $Height - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-IconPngBytes {
  param([int]$Size)

  $bitmap = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $margin = [single]($Size * 0.045)
  $side = [single]($Size - ($margin * 2))
  $radius = [single]($Size * 0.235)
  $shape = New-RoundedRectanglePath $margin $margin $side $side $radius
  $bounds = New-Object System.Drawing.RectangleF(0, 0, $Size, $Size)
  $gradient = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bounds,
    [System.Drawing.Color]::FromArgb(255, 255, 142, 50),
    [System.Drawing.Color]::FromArgb(255, 227, 79, 3),
    52.0
  )
  $graphics.FillPath($gradient, $shape)
  $gradient.Dispose()
  $shape.Dispose()

  $highlight = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(28, 255, 255, 255))
  $highlightPath = New-RoundedRectanglePath ($margin + ($Size * 0.03)) ($margin + ($Size * 0.03)) ($side - ($Size * 0.06)) ($side * 0.48) ($radius * 0.78)
  $graphics.FillPath($highlight, $highlightPath)
  $highlight.Dispose()
  $highlightPath.Dispose()

  $white = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)
  $softWhite = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(234, 255, 255, 255))

  $top = New-Object System.Drawing.PointF[] 4
  $top[0] = New-Object System.Drawing.PointF([single]($Size * 0.50), [single]($Size * 0.205))
  $top[1] = New-Object System.Drawing.PointF([single]($Size * 0.785), [single]($Size * 0.37))
  $top[2] = New-Object System.Drawing.PointF([single]($Size * 0.50), [single]($Size * 0.535))
  $top[3] = New-Object System.Drawing.PointF([single]($Size * 0.215), [single]($Size * 0.37))
  $graphics.FillPolygon($softWhite, $top)

  $penWidth = [single][Math]::Max(1.45, $Size * 0.075)
  $pen = New-Object System.Drawing.Pen($white, $penWidth)
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  $middle = New-Object System.Drawing.PointF[] 3
  $middle[0] = New-Object System.Drawing.PointF([single]($Size * 0.225), [single]($Size * 0.545))
  $middle[1] = New-Object System.Drawing.PointF([single]($Size * 0.50), [single]($Size * 0.705))
  $middle[2] = New-Object System.Drawing.PointF([single]($Size * 0.775), [single]($Size * 0.545))
  $graphics.DrawLines($pen, $middle)

  $bottom = New-Object System.Drawing.PointF[] 3
  $bottom[0] = New-Object System.Drawing.PointF([single]($Size * 0.225), [single]($Size * 0.705))
  $bottom[1] = New-Object System.Drawing.PointF([single]($Size * 0.50), [single]($Size * 0.865))
  $bottom[2] = New-Object System.Drawing.PointF([single]($Size * 0.775), [single]($Size * 0.705))
  $graphics.DrawLines($pen, $bottom)

  $pen.Dispose()
  $softWhite.Dispose()
  $graphics.Dispose()

  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  $bytes = $stream.ToArray()
  $stream.Dispose()
  return ,$bytes
}

$sizes = @(16, 24, 32, 48, 64, 128, 256)
$frames = @()
foreach ($size in $sizes) {
  $frames += ,@{
    Size = $size
    Bytes = (New-IconPngBytes $size)
  }
}

$largeFrame = $frames | Where-Object { $_.Size -eq 256 } | Select-Object -First 1
[System.IO.File]::WriteAllBytes((Join-Path $output "icon.png"), $largeFrame.Bytes)

$iconStream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($iconStream)
$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$frames.Count)

$offset = 6 + (16 * $frames.Count)
foreach ($frame in $frames) {
  $dimension = if ($frame.Size -eq 256) { 0 } else { $frame.Size }
  $writer.Write([byte]$dimension)
  $writer.Write([byte]$dimension)
  $writer.Write([byte]0)
  $writer.Write([byte]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]32)
  $writer.Write([uint32]$frame.Bytes.Length)
  $writer.Write([uint32]$offset)
  $offset += $frame.Bytes.Length
}
foreach ($frame in $frames) {
  $writer.Write($frame.Bytes)
}
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $output "icon.ico"), $iconStream.ToArray())
$writer.Dispose()
$iconStream.Dispose()

Write-Output "Icon generated: $(Join-Path $output 'icon.ico')"
