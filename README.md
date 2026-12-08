# QuizStack

QuizStack is a quiz web app covering algorithms, data structures, and networking. It stores quiz questions in MySQL and uses AI to evaluate short answers and provide feedback.

**Live app:** https://quizstack4020.duckdns.org/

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

## Dataset credits

All quiz questions come from these published datasets:

- **SAF (Short Answer Feedback)**, Filighera, A., Parihar, S., Steuer, T., Meuser, T., & Ochs, S. (2022). *Your Answer is Incorrect… Would you like to know why? Introducing a Bilingual Short Answer Feedback Dataset.* ACL 2022. MIT License. https://github.com/SebOchs/SAF
- **Mohler dataset**, Mohler, M., Bunescu, R., & Mihalcea, R. (2011). *Learning to Grade Short Answer Questions using Semantic Similarity Measures and Dependency Graph Alignments.* ACL-HLT 2011. Used for academic purposes with citation.
- **CS-Bench**, Song, X., et al. (2025). *CS-Bench: A Comprehensive Benchmark for Large Language Models towards Computer Science Mastery.* ICLR 2025. Licensed under CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/). https://github.com/csbench/csbench
  - Changes made: selected 96 multiple-choice and true/false questions matching our topics, removed questions with errors or ambiguous options, removed blank markers, and shuffled the answer options.

This project is for non-commercial educational use (ITEC 4020).
