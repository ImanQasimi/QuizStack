// Builds database/seed.sql from the dataset JSON that prepare-dataset.js makes.
//
//   node database/build-seed.js
//
// Each quiz in the JSON becomes one row in `quizzes`. The difficulty is set
// for the whole quiz (easy / medium / hard), not for each question.
// The labelled student answers ("tests") go in evaluation_responses.

const fs = require("node:fs");
const path = require("node:path");

// CHANGE THIS if your JSON file has a different name or folder
const INPUT = path.join(__dirname, "data", "dataset.json");
const OUT = path.join(__dirname, "seed.sql");

const dataset = JSON.parse(fs.readFileSync(INPUT, "utf8"));

const sql = (value) => {
    if (value === null || value === undefined) return "NULL";
    if (typeof value === "number") return String(value);
    return "'" + String(value).replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
};

const lines = ["USE quizstack;", ""];
let questionId = 0;
let responseCount = 0;

dataset.quizzes.forEach((quiz, quizIndex) => {
    const quizId = quizIndex + 1;
    lines.push(`-- ${quiz.title}`);
    lines.push(
        "INSERT INTO quizzes (id, title, subject, difficulty, description) VALUES (" +
        [quizId, sql(quiz.title), sql(quiz.subject), sql(quiz.difficulty), sql(quiz.description)].join(", ") + ");"
    );

    quiz.questions.forEach((q, i) => {
        questionId++;
        lines.push(
            "INSERT INTO questions (id, quiz_id, position, type, text, answer, explanation, source, source_ref, avg_score) VALUES (" +
            [questionId, quizId, i + 1, sql(q.type), sql(q.text), sql(q.answer), sql(q.explanation),
                sql(q.source), sql(q.sourceRef), q.avgScore ?? "NULL"].join(", ") + ");"
        );

        // true-false questions have no options in the JSON, so add them here
        const options = q.type === "true-false" ? ["True", "False"] : q.options || [];
        options.forEach((text, j) => {
            lines.push(`INSERT INTO question_options (question_id, position, option_text) VALUES (${questionId}, ${j + 1}, ${sql(text)});`);
        });

        // labelled student answers for the AI evaluation
        (q.tests || []).forEach((t) => {
            responseCount++;
            lines.push(
                "INSERT INTO evaluation_responses (question_id, student_answer, expected_label, human_score, source_ref) VALUES (" +
                [questionId, sql(t.studentAnswer), sql(t.label), t.humanScore, sql(t.sourceRef)].join(", ") + ");"
            );
        });
    });
    lines.push("");
});

// check every quiz before writing anything
const problems = [];
dataset.quizzes.forEach((quiz) => {
    quiz.questions.forEach((q) => {
        if (q.type !== "short-answer" && q.type !== "true-false" && !(q.options || []).includes(q.answer)) {
            problems.push(`${quiz.slug}: answer is not one of the options -> ${q.text}`);
        }
        if (q.type === "true-false" && !["True", "False"].includes(q.answer)) {
            problems.push(`${quiz.slug}: true-false answer must be True or False -> ${q.text}`);
        }
    });
});
if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
}

fs.writeFileSync(OUT, lines.join("\n"));
console.log(`Wrote ${OUT}: ${dataset.quizzes.length} quizzes, ${questionId} questions, ${responseCount} labelled answers.`);
dataset.quizzes.forEach((q) => console.log(`  ${q.difficulty.padEnd(6)} ${q.questions.length} questions  ${q.title}`));