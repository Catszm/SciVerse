param([ValidateSet('run','test','check','init','vocab')][string]$Task = 'run', [string]$Operation = 'validate', [string]$VocabPath = 'server/data/english-sample.json')
$ErrorActionPreference='Stop'
$projectRoot=Split-Path $PSScriptRoot -Parent
Set-Location $projectRoot
$localCargo=Join-Path $projectRoot 'work\toolchain\cargo'
if(Test-Path (Join-Path $localCargo 'bin\cargo.exe')) {
 $env:CARGO_HOME=$localCargo
 $env:RUSTUP_HOME=Join-Path $projectRoot 'work\toolchain\rustup'
 $env:CARGO_TARGET_DIR=Join-Path $projectRoot 'work\target'
 $env:PATH=(Join-Path $localCargo 'bin')+';'+$env:PATH
 $toolchain='+stable-x86_64-pc-windows-msvc'
} else { $toolchain='+stable' }
if(-not (Get-Command cargo -ErrorAction SilentlyContinue)){throw 'Install Rust stable MSVC and Visual Studio C++ Build Tools first.'}
switch($Task){
 'run' { & cargo $toolchain run --manifest-path server/Cargo.toml --bin sciverse-server }
 'init' { & cargo $toolchain run --manifest-path server/Cargo.toml --bin init_db }
 'test' { & cargo $toolchain test --manifest-path server/Cargo.toml }
 'check' { & cargo $toolchain check --manifest-path server/Cargo.toml }
 'vocab' { & cargo $toolchain run --manifest-path server/Cargo.toml --bin vocab -- $Operation $VocabPath }
}
exit $LASTEXITCODE
