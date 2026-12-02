# End-to-end fixture for the automatic story sync (CI only, Windows).
#
# Reads the story lines from a JSON fixture, speaks every line with the
# Windows SAPI voice into 16 kHz mono PCM, joins the lines with natural pauses
# (and a faint room tone) and writes:
#   <out>.wav         the narration
#   <out>.truth.json  per line: the exact sample where its first word starts
#                     (SAPI word-boundary event) and where its audio ends
param(
  [Parameter(Mandatory = $true)][string]$Story,
  [Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Speech
$speechDll = ([System.Speech.Synthesis.SpeechSynthesizer]).Assembly.Location
Add-Type -ReferencedAssemblies $speechDll -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Speech.AudioFormat;
using System.Speech.Synthesis;

public static class Narrator {
  public static long[] SpeakLine(string text, MemoryStream pcm) {
    var synth = new SpeechSynthesizer();
    var firstWord = -1L;
    synth.SpeakProgress += (s, e) => { System.Threading.Interlocked.CompareExchange(ref firstWord, (long)e.AudioPosition.TotalMilliseconds, -1L); };
    synth.Rate = 0;
    synth.SetOutputToAudioStream(pcm, new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
    synth.Speak(text);
    // Progress events may arrive on a pool thread just after Speak returns.
    for (int i = 0; i < 100 && System.Threading.Interlocked.Read(ref firstWord) < 0; i++) System.Threading.Thread.Sleep(10);
    synth.SetOutputToNull();
    synth.Dispose();
    return new long[] { firstWord };
  }
}
"@

$lines = (Get-Content -Raw -Encoding UTF8 $Story | ConvertFrom-Json).lines
$rand = New-Object System.Random 42
$all = New-Object System.IO.MemoryStream
$truth = @()

function Add-Silence([System.IO.MemoryStream]$stream, [int]$ms) {
  $samples = [int](16 * $ms)
  $bytes = New-Object byte[] ($samples * 2)
  for ($i = 0; $i -lt $samples; $i++) {
    $v = [int16]($rand.Next(-40, 41))
    $b = [BitConverter]::GetBytes($v)
    $bytes[2 * $i] = $b[0]; $bytes[2 * $i + 1] = $b[1]
  }
  $stream.Write($bytes, 0, $bytes.Length)
}

Add-Silence $all 700
foreach ($line in $lines) {
  $clip = New-Object System.IO.MemoryStream
  $first = [Narrator]::SpeakLine($line.text, $clip)[0]
  $offsetMs = [math]::Round($all.Length / 32.0)
  $bytes = $clip.ToArray()
  $all.Write($bytes, 0, $bytes.Length)
  $endMs = [math]::Round($all.Length / 32.0)
  $truth += [pscustomobject]@{ id = $line.id; onsetMs = [int]($offsetMs + $first); clipStartMs = [int]$offsetMs; clipEndMs = [int]$endMs }
  Add-Silence $all (350 + $rand.Next(0, 700))
}
Add-Silence $all 900

$data = $all.ToArray()
$wav = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $wav
$w.Write([Text.Encoding]::ASCII.GetBytes("RIFF")); $w.Write([int](36 + $data.Length)); $w.Write([Text.Encoding]::ASCII.GetBytes("WAVE"))
$w.Write([Text.Encoding]::ASCII.GetBytes("fmt ")); $w.Write([int]16); $w.Write([int16]1); $w.Write([int16]1); $w.Write([int]16000); $w.Write([int]32000); $w.Write([int16]2); $w.Write([int16]16)
$w.Write([Text.Encoding]::ASCII.GetBytes("data")); $w.Write([int]$data.Length); $w.Write($data)
$w.Flush()
[IO.File]::WriteAllBytes("$Out.wav", $wav.ToArray())
$voice = (New-Object System.Speech.Synthesis.SpeechSynthesizer).Voice.Name
[pscustomobject]@{ voice = $voice; durationMs = [int]($data.Length / 32); lines = $truth } | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 "$Out.truth.json"
Write-Host "narration: $($lines.Count) lines, $([int]($data.Length / 32000)) s, voice $voice"
