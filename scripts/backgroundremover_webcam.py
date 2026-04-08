import argparse
import json
import os
import subprocess
import sys
from pathlib import Path


def _recommend_settings(gpu_name: str | None, gpu_memory_mib: int | None) -> tuple[int, int]:
    normalized_name = (gpu_name or "").lower()

    if "p104-100" in normalized_name:
        return 1, 1

    if gpu_memory_mib is None:
        return 1, 1

    if gpu_memory_mib >= 12 * 1024:
        return 2, 2

    if gpu_memory_mib >= 8 * 1024:
        return 1, 2

    return 1, 1


def _resolve_ffmpeg_tools() -> tuple[str | None, str | None, str | None]:
    venv_root = Path(sys.executable).resolve().parent.parent
    tools_root = venv_root / "ffmpeg-tools"

    ffmpeg_candidates = [
        tools_root / "bin" / "ffmpeg.exe",
        *tools_root.rglob("ffmpeg.exe"),
    ]
    ffprobe_candidates = [
        tools_root / "bin" / "ffprobe.exe",
        *tools_root.rglob("ffprobe.exe"),
    ]

    ffmpeg_path = next((candidate for candidate in ffmpeg_candidates if candidate.is_file()), None)
    ffprobe_path = next((candidate for candidate in ffprobe_candidates if candidate.is_file()), None)
    if ffmpeg_path and ffprobe_path:
        return str(ffmpeg_path), str(ffprobe_path), None

    try:
        import imageio_ffmpeg  # type: ignore

        imageio_ffmpeg_path = Path(imageio_ffmpeg.get_ffmpeg_exe())
        if imageio_ffmpeg_path.is_file() and ffprobe_path:
            return str(imageio_ffmpeg_path), str(ffprobe_path), None
    except Exception:
        pass

    return None, None, "ffmpeg/ffprobe tools were not found. Run install-backgroundremover-p104.ps1."


def _collect_diagnostics() -> dict:
    python_path = sys.executable
    script_path = str(Path(__file__).resolve())
    ffmpeg_path, ffprobe_path, ffmpeg_error = _resolve_ffmpeg_tools()

    diagnostics = {
        "status": "missing-runtime",
        "pythonPath": python_path,
        "scriptPath": script_path,
        "ffmpegPath": ffmpeg_path,
        "torchVersion": None,
        "backgroundRemoverInstalled": False,
        "cudaAvailable": False,
        "gpuName": None,
        "gpuMemoryMiB": None,
        "recommendedGpuBatchSize": 1,
        "recommendedWorkers": 1,
        "message": "",
        "error": None,
    }

    try:
        import backgroundremover  # type: ignore  # noqa: F401

        diagnostics["backgroundRemoverInstalled"] = True
    except Exception as exc:  # pragma: no cover - runtime dependent
        diagnostics["error"] = str(exc)
        diagnostics["message"] = (
            "backgroundremover is not installed in this Python environment."
        )

    try:
        import torch  # type: ignore

        diagnostics["torchVersion"] = getattr(torch, "__version__", None)
        diagnostics["cudaAvailable"] = bool(torch.cuda.is_available())
        if diagnostics["cudaAvailable"]:
            diagnostics["gpuName"] = str(torch.cuda.get_device_name(0))
            props = torch.cuda.get_device_properties(0)
            diagnostics["gpuMemoryMiB"] = int(round(props.total_memory / 1024 / 1024))
    except Exception as exc:  # pragma: no cover - runtime dependent
        diagnostics["error"] = str(exc)
        if not diagnostics["message"]:
            diagnostics["message"] = "PyTorch is not available or could not initialize CUDA."

    gpu_batch_size, workers = _recommend_settings(
        diagnostics["gpuName"], diagnostics["gpuMemoryMiB"]
    )
    diagnostics["recommendedGpuBatchSize"] = gpu_batch_size
    diagnostics["recommendedWorkers"] = workers

    if not ffmpeg_path or not ffprobe_path:
        diagnostics["status"] = "missing-ffmpeg"
        diagnostics["message"] = (
            "ffmpeg/ffprobe tools are not available. Run scripts/install-backgroundremover-p104.ps1."
        )
        if ffmpeg_error:
            diagnostics["error"] = ffmpeg_error
        return diagnostics

    if not diagnostics["backgroundRemoverInstalled"]:
        diagnostics["status"] = "missing-runtime"
        if not diagnostics["message"]:
            diagnostics["message"] = (
                "backgroundremover is not installed in this Python environment."
            )
        return diagnostics

    diagnostics["status"] = "ready" if diagnostics["cudaAvailable"] else "cpu-only"
    if diagnostics["status"] == "ready":
        diagnostics["message"] = (
            f"CUDA is available on {diagnostics['gpuName']} with conservative defaults "
            f"gb={gpu_batch_size}, workers={workers}."
        )
    else:
        diagnostics["message"] = (
            "backgroundremover is installed, but CUDA is unavailable. Processing will fall back to CPU."
        )

    return diagnostics


def _build_process_command(
    input_path: str,
    output_path: str,
    model: str,
    gpu_batch_size: int,
    workers: int,
    alpha_codec: str,
) -> list[str]:
    return [
        sys.executable,
        "-m",
        "backgroundremover.cmd.cli",
        "-i",
        input_path,
        "-o",
        output_path,
        "-tv",
        "-m",
        model,
        "-gb",
        str(gpu_batch_size),
        "-wn",
        str(workers),
        "--alpha-codec",
        alpha_codec,
    ]


def _handle_process(args: argparse.Namespace) -> int:
    diagnostics = _collect_diagnostics()
    if diagnostics["status"] not in {"ready", "cpu-only"}:
        print(
            json.dumps(
                {
                    "success": False,
                    "message": diagnostics["message"],
                    "diagnostics": diagnostics,
                }
            )
        )
        return 1

    input_path = str(Path(args.input).resolve())
    output_path = str(Path(args.output).resolve())
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    ffmpeg_path = diagnostics["ffmpegPath"]
    if ffmpeg_path:
        ffmpeg_dir = str(Path(ffmpeg_path).parent)
        env["PATH"] = ffmpeg_dir + os.pathsep + env.get("PATH", "")
        env["IMAGEIO_FFMPEG_EXE"] = ffmpeg_path

    gpu_batch_size = (
        int(args.gpu_batch_size)
        if args.gpu_batch_size is not None
        else diagnostics["recommendedGpuBatchSize"]
    )
    workers = (
        int(args.workers)
        if args.workers is not None
        else diagnostics["recommendedWorkers"]
    )

    command = _build_process_command(
        input_path=input_path,
        output_path=output_path,
        model=args.model,
        gpu_batch_size=gpu_batch_size,
        workers=workers,
        alpha_codec=args.alpha_codec,
    )

    try:
        result = subprocess.run(
            command,
            env=env,
            cwd=str(Path(__file__).resolve().parent.parent),
            check=False,
            capture_output=True,
            text=True,
        )
    except Exception as exc:  # pragma: no cover - runtime dependent
        print(
            json.dumps(
                {
                    "success": False,
                    "message": "Failed to launch backgroundremover.",
                    "error": str(exc),
                    "diagnostics": diagnostics,
                }
            )
        )
        return 1

    if result.returncode != 0:
        print(
            json.dumps(
                {
                    "success": False,
                    "message": "backgroundremover returned a non-zero exit code.",
                    "error": result.stderr.strip() or result.stdout.strip(),
                    "stdout": result.stdout,
                    "stderr": result.stderr,
                    "diagnostics": diagnostics,
                }
            )
        )
        return result.returncode

    print(
        json.dumps(
            {
                "success": True,
                "path": output_path,
                "gpuBatchSize": gpu_batch_size,
                "workers": workers,
                "alphaCodec": args.alpha_codec,
                "model": args.model,
                "diagnostics": diagnostics,
            }
        )
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    subparsers = parser.add_subparsers(dest="command", required=True)

    diagnostics_parser = subparsers.add_parser("diagnostics")
    diagnostics_parser.set_defaults(command="diagnostics")

    process_parser = subparsers.add_parser("process")
    process_parser.add_argument("--input", required=True)
    process_parser.add_argument("--output", required=True)
    process_parser.add_argument("--model", default="u2net_human_seg")
    process_parser.add_argument("--gpu-batch-size", type=int, default=None)
    process_parser.add_argument("--workers", type=int, default=None)
    process_parser.add_argument("--alpha-codec", default="libvpx-vp9")

    args = parser.parse_args()

    if args.command == "diagnostics":
        print(json.dumps(_collect_diagnostics()))
        return 0

    return _handle_process(args)


if __name__ == "__main__":
    raise SystemExit(main())
