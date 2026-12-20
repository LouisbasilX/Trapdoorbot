param(
    [int]$TrainPositions = 20000,
    [int]$ValidationPositions = 5000,
    [int]$Epochs = 2,
    [switch]$InstallDependencies
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$engine = Join-Path $root 'training\variant-nnue-tools\src\stockfish.exe'
$trainer = Join-Path $root 'training\variant-nnue-pytorch'
$runDir = Join-Path $root 'training\runs\trapdoor-v1'
$netDir = Join-Path $root 'training\nets'
$windowsPython = 'C:\Users\pc\AppData\Local\Programs\Python\Python310\python.exe'
$python = if (Test-Path $windowsPython) { $windowsPython } else { 'python' }

if (-not (Test-Path $engine)) {
    throw "Training engine not found: $engine"
}

New-Item -ItemType Directory -Force $runDir | Out-Null
New-Item -ItemType Directory -Force $netDir | Out-Null

if ($InstallDependencies) {
    & $python -m pip install -r (Join-Path $trainer 'requirements-CPU.txt')
}

function Generate-Data([string]$Name, [int]$Count, [int]$Seed) {
    $output = Join-Path $runDir "$Name.bin"
    $commands = @(
        'setoption name Threads value 2'
        'setoption name UCI_Variant value trapdoor'
        'setoption name Use NNUE value false'
        'setoption name PruneAtShallowDepth value false'
        "generate_training_data depth 3 count $Count random_multi_pv 4 random_multi_pv_diff 100 random_move_count 8 random_move_max_ply 24 write_min_ply 5 eval_limit 10000 seed $Seed output_file_name $runDir\$Name"
        'quit'
    )
    $commands | & $engine
    if (-not (Test-Path $output)) {
        throw "Training data was not generated: $output"
    }
}

Generate-Data 'train' $TrainPositions 1
Generate-Data 'val' $ValidationPositions 2

$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if (-not $cmake) {
    $vsCmake = 'C:\Program Files\Microsoft Visual Studio\2022\Community\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
    if (Test-Path $vsCmake) {
        $cmake = $vsCmake
    } else {
        throw 'CMake is required to build the training data loader.'
    }
}

Push-Location $trainer
try {
    & $cmake . -Bbuild '-DCMAKE_BUILD_TYPE=RelWithDebInfo' '-DCMAKE_INSTALL_PREFIX=./'
    & $cmake --build ./build --config RelWithDebInfo --target install

    & $python train.py (Join-Path $runDir 'train.bin') (Join-Path $runDir 'val.bin') `
        --accelerator cpu --threads 2 --num-workers 1 `
        --batch-size 1024 --epoch-size $TrainPositions --validation-size $ValidationPositions `
        --max_epochs $Epochs --enable_progress_bar false `
        --default_root_dir (Join-Path $runDir 'logs')

    $checkpoint = Get-ChildItem (Join-Path $runDir 'logs') -Filter last.ckpt -Recurse |
        Select-Object -First 1
    if (-not $checkpoint) {
        throw 'Training did not produce a checkpoint.'
    }

    $net = Join-Path $netDir 'trapdoor-v1.nnue'
    & $python serialize.py $checkpoint.FullName $net
    if (-not (Test-Path $net)) {
        throw "Network serialization failed: $net"
    }
} finally {
    Pop-Location
}

Write-Host "Trapdoor training complete: $net"
