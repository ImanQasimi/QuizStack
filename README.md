# QuizStack

QuizStack is a quiz web app covering algorithms, data structures, and networking. It stores quiz questions in MySQL and uses AI to evaluate short answers and provide feedback.

## Run the app

### 1. Set up the environment

Make sure MySQL is installed and running. If you do not already have a `.env` file, copy `.env.example` to `.env`. Then edit `.env` and fill in:

- `DB_PASSWORD`: your MySQL root password
- `GROQ_API_KEY`: your Groq API key
- Keep `DB_HOST=localhost`, `DB_PORT=3306`, `DB_USER=root`, and `DB_NAME=quizstack` unless your setup uses different values.

Do not share or commit your `.env` file.

### 2. Install the Node.js packages

From the project root, run:

```text
npm install
```

### 3. Create and seed the database

In a terminal, move into the database folder:

```text
cd database
```

Run these commands from **Command Prompt or Git Bash**:

```text
mysql -u root -p < schema.sql
mysql -u root -p < seed.sql
```

Enter your MySQL root password when prompted. These scripts create/reset the app's tables and load the quiz data.

### 4. Start the backend

From the database folder, return to the project root and start the backend:

```text
cd ..
cd backend
node server.js
```

Leave this terminal running. The backend uses the `.env` file in the project root.

### 5. Open the frontend

In VS Code, open `frontend/index.html` and choose **Open with Live Server**. Keep the backend running so the page can load quizzes and submit answers.
