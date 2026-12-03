#!/usr/bin/env bash
set -euo pipefail
revision=0f8899ff8372f6fd5b0d374a1c6b532b7c4cf92f
repository=${1:?Pass the path to a local clone of Aspose.Imaging.Foss}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/reference" "$work/oracle" "$work/feed"
git -C "$repository" archive "$revision" src/Aspose.Imaging.Foss \
    tests/Aspose.Imaging.Foss.Tests/{ByteBuilder,SampleImages}.cs \
    tests/Aspose.Imaging.Foss.Tests/TestData | tar -x -C "$work/reference"
cp test/reference/{Oracle.csproj,Program.cs} "$work/oracle/"
dotnet build "$work/oracle/Oracle.csproj" --source "$work/feed" -o "$work/bin" --verbosity quiet
dotnet "$work/bin/Oracle.dll" "$work/reference/tests/Aspose.Imaging.Foss.Tests/TestData" | node test/reference/compare.mjs "$work/input.bin"
