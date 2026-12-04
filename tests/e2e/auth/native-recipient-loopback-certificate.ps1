$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true' -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_RUN_ATTEMPT -ne '1' -or -not $IsLinux) { throw 'HOSTED_ONLY' }
$root = Join-Path $env:RUNNER_TEMP 'era-native-recipient-20261204'
if (-not (Test-Path -LiteralPath $root -PathType Container)) { throw 'PROFILE_REQUIRED' }
$rsa = [Security.Cryptography.RSA]::Create(2048)
try {
 $req = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=127.0.0.1',$rsa,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
 $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new(); $san.AddIpAddress([Net.IPAddress]::Parse('127.0.0.1')); $req.CertificateExtensions.Add($san.Build())
 $req.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false,$false,0,$true))
 $oids = [Security.Cryptography.OidCollection]::new(); [void]$oids.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
 $req.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($oids,$true))
 $cert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1),[DateTimeOffset]::UtcNow.AddMinutes(45))
 foreach($pair in @(@('loopback.pfx',$cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx,'')),@('loopback.cer',$cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert)))) {
   $stream=[IO.File]::Open((Join-Path $root $pair[0]),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
   try { $stream.Write($pair[1],0,$pair[1].Length);$stream.Flush($true) } finally { $stream.Dispose() }
 }
 $cert.Dispose()
} finally { $rsa.Dispose() }
