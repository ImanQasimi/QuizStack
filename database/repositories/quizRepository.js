// Quiz data access (repository pattern).
// server.js calls these functions instead of reading a hardcoded array.
// The objects returned have the same shape the old QUIZZES array had,
// so the rest of server.js and the frontend work unchanged.
const pool = require("../db/connection");

const QUIZ_QUESTION_LIMIT = 10;
const SHORT_ANSWER_QUESTION_COUNT = 5;

function shuffle(items) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    return shuffled;
}

function invalidQuestionSelection() {
    const error = new Error("Invalid question selection.");
    error.code = "INVALID_QUESTION_SELECTION";
    return error;
}

function selectQuestions(questionPool, requestedIds) {
    if (requestedIds !== undefined) {
        if (!Array.isArray(requestedIds) || requestedIds.length !== QUIZ_QUESTION_LIMIT) {
            throw invalidQuestionSelection();
        }

        const ids = requestedIds.map(Number);
        if (ids.some((id) => !Number.isInteger(id)) || new Set(ids).size !== ids.length) {
            throw invalidQuestionSelection();
        }

        const questionsById = new Map(questionPool.map((question) => [question.id, question]));
        const selected = ids.map((id) => questionsById.get(id));
        if (
            selected.some((question) => !question) ||
            selected.filter((question) => question.type === "short-answer").length !== SHORT_ANSWER_QUESTION_COUNT
        ) {
            throw invalidQuestionSelection();
        }
        return selected;
    }

    const shortAnswers = questionPool.filter((question) => question.type === "short-answer");
    const objective = questionPool.filter((question) => question.type !== "short-answer");
    if (
        shortAnswers.length < SHORT_ANSWER_QUESTION_COUNT ||
        objective.length < QUIZ_QUESTION_LIMIT - SHORT_ANSWER_QUESTION_COUNT
    ) {
        throw new Error("This quiz does not have enough questions to create a 10-question quiz.");
    }

    return shuffle([
        ...shuffle(shortAnswers).slice(0, SHORT_ANSWER_QUESTION_COUNT),
        ...shuffle(objective).slice(0, QUIZ_QUESTION_LIMIT - SHORT_ANSWER_QUESTION_COUNT),
    ]);
}

// Quiz cards show the attempt size, capped at the 10-question limit.
async function listQuizzes() {
    const [rows] = await pool.query(`
        SELECT q.id, q.title, q.subject, q.difficulty, q.description,
               LEAST(COUNT(x.id), ${QUIZ_QUESTION_LIMIT}) AS questionCount
        FROM quizzes q
        LEFT JOIN questions x ON x.quiz_id = q.id
        GROUP BY q.id
        ORDER BY q.id`);
    return rows.map((row) => ({ ...row, questionCount: Number(row.questionCount) }));
}

// Select a randomized 10-question attempt, or reload a specific selection for grading.
// Returns null if the quiz doesn't exist.
async function getQuiz(id, requestedQuestionIds) {
    const [quizzes] = await pool.query(
        "SELECT id, title, subject, difficulty, description FROM quizzes WHERE id = ?",
        [id]
    );
    if (quizzes.length === 0) return null;

    const [questionPool] = await pool.query(
        `SELECT id, type, text, answer, explanation
         FROM questions WHERE quiz_id = ? ORDER BY position`,
        [id]
    );
    const questions = selectQuestions(questionPool, requestedQuestionIds);
    const questionIds = questions.map((question) => question.id);
    const [options] = await pool.query(
        `SELECT o.question_id, o.option_text
         FROM question_options o
         JOIN questions x ON x.id = o.question_id
         WHERE x.quiz_id = ? AND x.id IN (?)
         ORDER BY o.question_id, o.position`,
        [id, questionIds]
    );
    const shortAnswerIds = questions
        .filter((question) => question.type === "short-answer")
        .map((question) => question.id);
    let evaluationExamples = [];
    if (shortAnswerIds.length > 0) {
        [evaluationExamples] = await pool.query(
            `SELECT question_id, student_answer, expected_label, teacher_feedback
             FROM evaluation_responses
             WHERE question_id IN (?)
             ORDER BY question_id, id`,
            [shortAnswerIds]
        );
    }

    const optionsByQuestion = new Map();
    for (const option of options) {
        if (!optionsByQuestion.has(option.question_id)) optionsByQuestion.set(option.question_id, []);
        optionsByQuestion.get(option.question_id).push(option.option_text);
    }

    const examplesByQuestion = new Map();
    for (const example of evaluationExamples) {
        if (!examplesByQuestion.has(example.question_id)) examplesByQuestion.set(example.question_id, []);
        examplesByQuestion.get(example.question_id).push({
            studentAnswer: example.student_answer,
            label: example.expected_label,
            teacherFeedback: example.teacher_feedback,
        });
    }

    return {
        ...quizzes[0],
        questions: questions.map((q) => {
            const question = { id: q.id, type: q.type, text: q.text, answer: q.answer, explanation: q.explanation };
            if (q.type === "short-answer") {
                question.answer = [q.answer];
                question.evaluationExamples = examplesByQuestion.get(q.id) || [];
            }
            else question.options = optionsByQuestion.get(q.id) || [];
            return question;
        }),
    };
}

module.exports = { listQuizzes, getQuiz };