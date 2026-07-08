# CollabWrite

CollabWrite is a real-time collaborative code editor we built for our IT-254 Web Technologies final project. It supports live coding with multiple users in the same room, executing code in different languages using a Docker backend, and tracking changes like a mini version of Git.

### Team Members
- Yash N Gandhi (@gandhiyash09) - 241IT082
- Dhruv Agrawal (@dhruvagrawal3125) - 241IT026
- Patil Rigved Ramesh (@rigved-1510) - 241IT052

**Department of Information Technology**  
*National Institute of Technology Karnataka (NITK) - Surathkal, India*

### Features
- **Real-time Collaboration**: Write code together instantly using Socket.io and CodeMirror.
- **Role Management**: The creator of a room is the "owner" and can set other users as "collaborators" or "viewers" to protect the code.
- **Code Execution Engine**: Run code securely. We used Docker to isolate the execution so infinite loops or memory leaks don't crash our main Node server.
- **Commit History**: Save versions of the code and restore them later if someone messes up the document.
- **Multiple Languages**: Supports JavaScript, Python, C++, C, and Java.

### Tech Stack
- **Frontend**: HTML, CSS, Vanilla JavaScript (CodeMirror for the editor)
- **Backend**: Node.js, Express, Socket.io
- **Execution**: Docker containers (Alpine linux images)

### How to Run Locally

1. Install the node dependencies:
   ```bash
   npm install
   ```

2. Make sure you have Docker Desktop installed and running on your machine. You'll need to pull the images for the execution engine to work smoothly:
   ```bash
   docker pull gcc:13.2
   docker pull node:20-alpine
   docker pull python:3.11-alpine
   docker pull eclipse-temurin:21-jdk-alpine
   ```

3. Start the local server:
   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000` in your browser.

### Note for Instructors / Reviewers
The `server/rooms.json` file is generated automatically when the app runs to store the active rooms and commit history. We added it to `.gitignore` so it doesn't upload our local testing data to GitHub.
