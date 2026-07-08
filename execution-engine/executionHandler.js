const fs = require("fs/promises");
const path = require("path");
const { spawn, exec } = require("child_process");
const crypto = require("crypto");

const STAGING_DIR = path.join(__dirname, "..", "staging");

function safeDockerPath(dir) {
  const resolved = path.resolve(dir);
  const resolvedStaging = path.resolve(STAGING_DIR);
  if (!resolved.startsWith(resolvedStaging)) {
    throw new Error(
      "Path traversal detected: directory is outside staging area",
    );
  }
  return resolved.replace(/\\/g, "/");
}

async function runInDocker(image, command, volumeDir) {
  const mountPath = safeDockerPath(volumeDir);
  const containerName = `collabwrite-exec-${crypto.randomBytes(8).toString("hex")}`;

  const args = [
    "run",
    "--rm",
    "-i",
    "--name",
    containerName,
    "--network",
    "none",
    "--memory",
    "128m",
    "--cpus",
    "0.5",
    "--user",
    "1000:1000",
    "--security-opt",
    "no-new-privileges:true",
    "--read-only",
    "--tmpfs",
    "/workspace:rw,exec,mode=1777",
    "--tmpfs",
    "/tmp:rw,exec,mode=1777",
    "-v",
    `${mountPath}:/code:ro`,
    "-w",
    "/workspace",
    image,
    "sh",
    "-c",
    command,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let finished = false;

    const timeout = setTimeout(() => {
      if (!finished) {
        exec(`docker rm -f ${containerName}`, () => {
          child.kill("SIGKILL");
        });
      }
    }, 5000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", async (error) => {
      finished = true;
      clearTimeout(timeout);
      await cleanup();
      reject(new Error(`Docker execution failed: ${error.message}`));
    });

    child.on("close", async (code, signal) => {
      finished = true;
      clearTimeout(timeout);
      await cleanup();

      if (signal === "SIGKILL" || code === 137) {
        return resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim() || "Execution timed out after 5 seconds.",
          error: true,
        });
      }

      if (code !== 0) {
        return resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim() || `Docker exited with code ${code}`,
          error: true,
        });
      }

      resolve({
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        error: false,
      });
    });

    async function cleanup() {
      try {
        await fs.rm(volumeDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failures
      }
    }
  });
}

async function createTempDir() {
  await fs.mkdir(STAGING_DIR, { recursive: true });
  return fs.mkdtemp(path.join(STAGING_DIR, "exec-"));
}

async function runJavaScript(code) {
  const tempDir = await createTempDir();
  await fs.writeFile(path.join(tempDir, "code.js"), code, "utf8");
  return runInDocker("node:20-alpine", "node /code/code.js", tempDir);
}

async function runPython(code) {
  const tempDir = await createTempDir();
  await fs.writeFile(path.join(tempDir, "code.py"), code, "utf8");
  return runInDocker("python:3.11-alpine", "python /code/code.py", tempDir);
}

async function runCpp(code) {
  const tempDir = await createTempDir();
  await fs.writeFile(path.join(tempDir, "code.cpp"), code, "utf8");
  const command =
    "g++ /code/code.cpp -o /workspace/code.out && /workspace/code.out";
  return runInDocker("gcc:13.2", command, tempDir);
}

async function runC(code) {
  const tempDir = await createTempDir();
  await fs.writeFile(path.join(tempDir, "code.c"), code, "utf8");
  const command =
    "gcc /code/code.c -o /workspace/code.out && /workspace/code.out";
  return runInDocker("gcc:13.2", command, tempDir);
}

async function runJava(code) {
  const tempDir = await createTempDir();
  await fs.writeFile(path.join(tempDir, "Main.java"), code, "utf8");
  const command =
    "javac -d /workspace /code/Main.java && java -cp /workspace Main";
  return runInDocker("eclipse-temurin:21-jdk-alpine", command, tempDir);
}

async function runCode(language, code) {
  switch (language) {
    case "python":
      return runPython(code);
    case "cpp":
      return runCpp(code);
    case "c":
      return runC(code);
    case "java":
      return runJava(code);
    case "javascript":
    default:
      return runJavaScript(code);
  }
}

module.exports = {
  runCode,
  runJavaScript,
  runPython,
  runCpp,
  runC,
  runJava,
};
