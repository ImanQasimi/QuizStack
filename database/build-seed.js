// Builds database/seed.sql from the two datasets.
// Each quiz gets 5 easy, 10 medium and 15 hard questions.
//
//   node database/build-seed.js
//
// Difficulty comes from database/data/difficulty-labels.json first,
// then from the question's own "difficulty" field if it has one.

const fs = require("node:fs");
const path = require("node:path");

const DATA = path.join(__dirname, "data");
const OUT = path.join(__dirname, "seed.sql");
const LABELS = path.join(DATA, "difficulty-labels.json");

const MIX = { easy: 5, medium: 10, hard: 15 };

const QUIZZES = [
    {
        id: 1, title: "Frontend Development", subject: "Web Development",
        description: "JavaScript, TypeScript, React, CSS and the web platform.",
        technologies: ["javascript", "typescript", "react", "web-platform", "css"],
        keywords: ["browser", "website", "url", "link", "https", "download", "pop-up", "popup", "extension"],
    },
    {
        id: 2, title: "Backend, APIs & Databases", subject: "Client-Server",
        description: "Node.js, HTTP, SQL databases and system design.",
        technologies: ["nodejs", "http-apis", "databases-sql", "system-design"],
        keywords: ["data", "password", "backup", "encrypt", "database", "account", "server", "cloud"],
    },
    {
        id: 3, title: "AI, Python & Cybersecurity", subject: "AI & Security",
        description: "AI engineering, Python and everyday security awareness.",
        technologies: ["ai-engineering", "python"],
        keywords: [], // any remaining questions
    },
];

const TYPE_MAP = { MCQ_SINGLE: "multiple-choice", TRUE_FALSE: "true-false", SHORT_ANSWER: "short-answer" };
const SKIP = ["modulo", "amendment", "formula", "inference engine", "all of the provided", "information assurance",
    "biometric", "constitution", "court", "statute", "calculate", "number of connections", "osi", "layer", "rfc", "release management"];

const sql = (value) => {
    if (value === null || value === undefined) return "NULL";
    if (typeof value === "number") return String(value);
    return "'" + String(value)
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n") + "'";
};

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));
const labels = fs.existsSync(LABELS) ? JSON.parse(fs.readFileSync(LABELS, "utf8")) : {};

function difficultyOf(ref, original) {
    const value = String(labels[ref]?.difficulty || original || "").trim().toLowerCase();
    return value in MIX ? value : null;
}

function fromCodePrep(q) {
    const type = TYPE_MAP[q.type];
    const base = {
        type, text: q.prompt, explanation: q.explanation, source: "codeprep", ref: String(q.id),
        difficulty: difficultyOf(String(q.id), q.difficulty),
    };
    if (type === "multiple-choice") {
        const correct = q.answer.options.find((o) => o.id === q.answer.correctOptionId);
        return { ...base, options: q.answer.options.map((o) => o.text), answer: correct.text };
    }
    if (type === "true-false") {
        return { ...base, options: ["True", "False"], answer: q.answer.value ? "True" : "False" };
    }
    return { ...base, options: [], answer: q.answer.sampleAnswer };
}

function fromCyberMetric(q, row) {
    const options = ["A", "B", "C", "D"].map((l) => String(q.answers[l]));
    const answer = String(q.answers[String(q.solution).trim().toUpperCase()]);
    const ref = `row-${row}`;
    return {
        type: "multiple-choice", text: q.question, options, answer,
        explanation: `The correct answer is: ${answer}.`, source: "cybermetric", ref,
        difficulty: difficultyOf(ref),
    };
}

const codeprep = readJson("codeprep-questions.json").questions;
const cysec = readJson("cybermetric.json").questions
    .map(fromCyberMetric)
    .filter((q) => {
        const all = [q.text, ...q.options].join(" ").toLowerCase();
        return !SKIP.some((k) => all.includes(k));
    });

const used = new Set();
const results = [];
const toLabel = new Map();
let short = false;

for (const quiz of QUIZZES) {
    // CodePrep questions are used first, CyberMetric fills the gaps
    const pool = [
        ...codeprep.filter((q) => quiz.technologies.includes(q.technology) && TYPE_MAP[q.type]).map(fromCodePrep),
        ...cysec.filter((q) => !quiz.keywords.length || quiz.keywords.some((k) => q.text.toLowerCase().includes(k))),
    ].filter((q) => !used.has(q.ref));

    const questions = [];
    const missing = [];
    for (const [level, count] of Object.entries(MIX)) {
        const picked = pool.filter((q) => q.difficulty === level).slice(0, count);
        picked.forEach((q) => used.add(q.ref));
        questions.push(...picked);
        if (picked.length < count) missing.push(`${count - picked.length} ${level}`);
    }

    if (missing.length) {
        short = true;
        console.log(`Quiz ${quiz.id} "${quiz.title}" still needs: ${missing.join(", ")}`);
        pool.filter((q) => !q.difficulty && !used.has(q.ref)).slice(0, 60)
            .forEach((q) => toLabel.set(q.ref, { difficulty: "", quiz: quiz.title, text: q.text }));
    }
    results.push({ quiz, questions });
}

if (short) {
    for (const [ref, entry] of toLabel) if (!labels[ref]) labels[ref] = entry;
    fs.writeFileSync(LABELS, JSON.stringify(labels, null, 2) + "\n");
    console.log(`\nseed.sql was NOT changed. Fill in "difficulty" (easy, medium or hard) in ${LABELS}, then run this again.`);
    process.exit(1);
}

const lines = [
    "-- Generated by database/build-seed.js - do not edit by hand.",
    "-- Questions from CodePrep (https://codeprep.dev), CC-BY-4.0.",
    "-- Cybersecurity questions from CyberMetric (https://github.com/cybermetric/CyberMetric), Tihanyi et al., IEEE CSR 2024.",
    "USE quizstack;",
    "SET FOREIGN_KEY_CHECKS = 0;",
    "TRUNCATE evaluation_results; TRUNCATE evaluation_responses;",
    "TRUNCATE question_options; TRUNCATE questions; TRUNCATE quizzes;",
    "SET FOREIGN_KEY_CHECKS = 1;",
    "",
];

let questionId = 0;
for (const { quiz, questions } of results) {
    lines.push(`INSERT INTO quizzes (id, title, subject, difficulty, description) VALUES (${[quiz.id, quiz.title, quiz.subject, "mixed", quiz.description].map(sql).join(", ")});`);
    questions.forEach((q, index) => {
        questionId++;
        lines.push(`INSERT INTO questions (id, quiz_id, position, type, difficulty, text, answer, explanation, source, source_ref) VALUES (${[questionId, quiz.id, index + 1, q.type, q.difficulty, q.text, q.answer, q.explanation, q.source, q.ref].map(sql).join(", ")});`);
        q.options.forEach((option, i) => {
            lines.push(`INSERT INTO question_options (question_id, position, option_text) VALUES (${questionId}, ${i + 1}, ${sql(option)});`);
        });
    });
    lines.push("");
    console.log(`Quiz ${quiz.id} "${quiz.title}": ${questions.length} questions`);
}

fs.writeFileSync(OUT, lines.join("\n") + "\n");
console.log(`Wrote ${OUT}`);