Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-AcademyIcon([int]$size, [string]$file, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  $green = [System.Drawing.Color]::FromArgb(14, 77, 58)
  $cream = [System.Drawing.Color]::FromArgb(255, 253, 248)
  $amber = [System.Drawing.Color]::FromArgb(242, 161, 59)

  $square = ($size -eq 180)
  if ($maskable -or $square) {
    $g.Clear($green)
  } else {
    $g.Clear([System.Drawing.Color]::Transparent)
    $radius = [float]($size * 0.22)
    $path = New-RoundedRectPath 0 0 $size $size $radius
    $brush = New-Object System.Drawing.SolidBrush($green)
    $g.FillPath($brush, $path)
    $brush.Dispose(); $path.Dispose()
  }

  $fontScale = if ($maskable) { 0.29 } else { 0.40 }
  $fontSize = [float]($size * $fontScale)
  $font = New-Object System.Drawing.Font("Georgia", $fontSize, ([System.Drawing.FontStyle]::Bold -bor [System.Drawing.FontStyle]::Italic), [System.Drawing.GraphicsUnit]::Pixel)
  $textBrush = New-Object System.Drawing.SolidBrush($cream)
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = [System.Drawing.StringAlignment]::Center
  $format.LineAlignment = [System.Drawing.StringAlignment]::Center
  $rect = New-Object System.Drawing.RectangleF(0, [float](-$size * 0.05), $size, $size)
  $g.DrawString("lb", $font, $textBrush, $rect, $format)

  $lineW = [float]($size * $(if ($maskable) { 0.20 } else { 0.29 }))
  $lineH = [float]($size * 0.045)
  $lineX = ($size - $lineW) / 2
  $lineY = [float]($size * 0.665)
  $linePath = New-RoundedRectPath $lineX $lineY $lineW $lineH ($lineH / 2)
  $amberBrush = New-Object System.Drawing.SolidBrush($amber)
  $g.FillPath($amberBrush, $linePath)

  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)

  $amberBrush.Dispose(); $linePath.Dispose(); $textBrush.Dispose(); $font.Dispose(); $format.Dispose(); $g.Dispose(); $bmp.Dispose()
  Write-Host "Generado $file ($size x $size)"
}

$dir = Join-Path $PSScriptRoot ""
New-AcademyIcon 192 (Join-Path $dir "icon-192.png") $false
New-AcademyIcon 512 (Join-Path $dir "icon-512.png") $false
New-AcademyIcon 512 (Join-Path $dir "icon-maskable-512.png") $true
New-AcademyIcon 180 (Join-Path $dir "apple-touch-icon.png") $false
