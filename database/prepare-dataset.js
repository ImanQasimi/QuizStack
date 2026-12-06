// Prepares the QuizStack question banks from three published datasets.
//
//   node database/prepare-dataset.js   (step 1: datasets -> data/quizstack-questions.json)
//   node database/build-seed.js        (step 2: JSON -> seed.sql)
//
// Sources (in database/data/sources):
//   SAF      - Short Answer Feedback dataset, communication networks course (English).
//              Filighera et al., ACL 2022. https://github.com/SebOchs/SAF  (MIT license)
//              Short-answer questions + real student answers marked Correct / Partially correct / Incorrect.
//   Mohler   - UNT Computer Science Short Answer Dataset v2.0, data structures course.
//              Mohler, Bunescu & Mihalcea, ACL-HLT 2011. Used with citation for academic purposes.
//              Short-answer questions + real student answers scored 0-5 by two graders.
//   CS-Bench - Computer science benchmark. Song et al., ICLR 2025. https://github.com/csbench/csbench
//              CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/).
//              Multiple-choice and true/false ("assertion") questions.
//              Changes we made: selected 96 questions, cleaned "( )" blank markers, shuffled answer options.
//
// What this script does:
//   1. Builds 6 topic question banks: short answers from SAF/Mohler, MC and T/F from CS-Bench.
//   2. Gives each set a difficulty from REAL student performance: the average score students got
//      on the set's short-answer questions. 2 highest = easy, 2 middle = medium, 2 lowest = hard.
//   3. Shuffles multiple-choice options (with a fixed seed, so every rebuild gives the same order).
//   4. Picks the AI evaluation test set: 5 short-answer questions per set x 3 real student answers
//      (one marked correct, one partially correct, one incorrect by the teachers) = 90 answers.
// Writes:
//   data/quizstack-questions.json  (used by build-seed.js)
//   data/evaluation-set.csv        (the labelled test set, for the report)

const fs = require("node:fs");
const path = require("node:path");

const DATA = path.join(__dirname, "data");
const SOURCES = path.join(DATA, "sources");

// ---------- the 6 sets ----------
// saf / mohler = short-answer question ids in that dataset; mc / tf = CS-Bench question ids
const SETS = [
    {
        slug: "sorting", title: "Sorting, Recursion & Algorithm Analysis", subject: "Algorithms",
        description: "Sorting algorithms, recursion and measuring algorithm efficiency.",
        mohler: ["5.1", "5.2", "5.3", "5.4", "11.10", "12.2", "12.3", "3.6", "3.7", "11.5", "11.6", "11.9"],
        mc: [14, 24, 322, 325, 332, 336, 339, 340, 369, 2224], tf: [387, 388, 466, 468, 469, 2239],
    },
    {
        slug: "lists", title: "Linked Lists, Stacks & Queues", subject: "Data Structures",
        description: "Linked lists, stacks and queues: how they work and when to use them.",
        mohler: ["7.1", "7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "8.1", "8.2", "8.3", "8.4", "8.5", "8.6", "8.7",
                 "9.1", "9.2", "9.3", "9.4", "9.5", "9.6", "9.7"],
        mc: [37, 49, 73, 76, 78, 79, 80, 87, 105, 131], tf: [392, 396, 405, 409, 410, 2228],
    },
    {
        slug: "arrays", title: "Arrays, Strings & Pointers", subject: "Data Structures",
        description: "Arrays, strings, pointers and how they are stored in memory.",
        mohler: ["4.1", "4.2", "4.3", "4.4", "4.5", "4.6", "4.7", "6.1", "6.2", "6.3", "6.4", "6.5", "6.6", "6.7"],
        mc: [77, 98, 135, 136, 137, 138, 139, 147, 149, 153], tf: [408, 416, 418, 421, 422, 2230],
    },
    {
        slug: "trees", title: "Trees", subject: "Data Structures",
        description: "Trees, binary trees, binary search trees and tree traversals.",
        mohler: ["10.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "12.8", "12.9"],
        mc: [167, 172, 173, 174, 175, 177, 180, 183, 2204, 2205], tf: [424, 426, 428, 429, 432, 435],
    },
    {
        slug: "datalink", title: "Networks: Data Link & LANs", subject: "Networking",
        description: "Data link layer, Ethernet, CSMA/CD, switches, hubs and bridges.",
        saf: ["2.1", "2.2", "2.3", "4.1", "4.2", "4.3", "10.3"],
        mc: [1162, 1178, 1188, 1191, 1195, 1198, 1230, 1238, 2315, 2316], tf: [1462, 1475, 1491, 1492, 1500, 2344],
    },
    {
        slug: "internet", title: "Networks: Internet, Transport & SDN", subject: "Networking",
        description: "IP, IPv6, DHCP, routing, TCP/UDP, congestion control and SDN.",
        saf: ["6.1", "6.2", "6.3", "8.1", "8.2", "8.3", "10.1", "10.2", "11.1", "11.2", "11.3", "11.4", "12.3"],
        mc: [1274, 1275, 1276, 1280, 1342, 1351, 1375, 1391, 1409, 1415], tf: [1512, 1536, 1537, 1543, 1545, 1547],
    },
];
const EVAL_QUESTIONS_PER_SET = 5;

// ---------- small helpers ----------
const clean = (text) => String(text)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const average = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const round = (value) => Number(value.toFixed(3));

// Shuffle with a fixed seed: the same question always gets the same order on every rebuild
function seededShuffle(items, seed) {
    const result = [...items];
    let state = seed;
    const random = () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state / 2147483648;
    };
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

// Pick a readable student answer: not empty, not too short/long, closest to the typical length
function pickAnswer(candidates) {
    const usable = candidates.filter((c) => c.text.length >= 25 && c.text.length <= 700 && !/^no submission/i.test(c.text));
    if (usable.length === 0) return null;
    const lengths = usable.map((c) => c.text.length).sort((a, b) => a - b);
    const median = lengths[Math.floor(lengths.length / 2)];
    return usable.sort((a, b) => Math.abs(a.text.length - median) - Math.abs(b.text.length - median))[0];
}

// Choose 3 test answers: one per label when the dataset has one. A missing label is filled with
// a second real answer (trying incorrect, then partial, then correct).
// pools[label] is a list of tiers: the first tier is preferred, later tiers are fallbacks.
function chooseTests(pools) {
    const chosen = [];
    const used = new Set();
    const take = (label) => {
        for (const tier of pools[label]) {
            const answer = pickAnswer(tier.filter((a) => !used.has(a.text)));
            if (answer) { used.add(answer.text); chosen.push({ label, answer }); return answer; }
        }
        return null;
    };
    for (const label of ["correct", "partial", "incorrect"]) take(label);
    for (const label of ["incorrect", "partial", "correct"]) {
        while (chosen.length < 3 && take(label)) { /* keep filling from this label */ }
    }
    return chosen;
}

// ---------- SAF (XML files) ----------
function readSafQuestion(id) {
    const answers = [];
    let question = null;
    for (const split of ["unseen_answers", "unseen_questions", "training"]) {
        const dir = path.join(SOURCES, "saf", split);
        const file = fs.readdirSync(dir).find((name) => name.startsWith(id + "_"));
        if (!file) continue;
        const xml = fs.readFileSync(path.join(dir, file), "utf8");
        question ??= {
            text: clean(xml.match(/<questionText>([\s\S]*?)<\/questionText>/)[1]),
            reference: clean(xml.match(/<referenceAnswer(?:\s[^>]*)?>([\s\S]*?)<\/referenceAnswer>/)[1]),
        };
        for (const block of xml.matchAll(/<studentAnswer id="([^"]+)">([\s\S]*?)<\/studentAnswer>/g)) {
            const get = (tag) => clean((block[2].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [])[1] || "");
            answers.push({
                ref: block[1], split, text: get("response"), feedback: get("response_feedback"),
                score: Number(get("score")), label: get("verification_feedback").toLowerCase(),
            });
        }
    }
    // Answers from the dataset's test splits are preferred; training answers are the fallback
    const test = answers.filter((a) => a.split !== "training");
    const train = answers.filter((a) => a.split === "training");
    const tiers = (label) => [test.filter((a) => a.label === label), train.filter((a) => a.label === label)];
    const tests = chooseTests({ correct: tiers("correct"), partial: tiers("partially correct"), incorrect: tiers("incorrect") })
        .map(({ label, answer: a }) => ({ label, studentAnswer: a.text, humanScore: a.score, teacherFeedback: a.feedback, sourceRef: `saf:${a.ref}` }));
    return {
        type: "short-answer", text: question.text, answer: question.reference,
        explanation: "Reference answer from the SAF dataset (TU Darmstadt communication networks course).",
        source: "saf", sourceRef: `saf:${id}`,
        avgScore: round(average(answers.map((a) => a.score))), // SAF scores are already 0-1
        candidateTests: tests,
    };
}

// ---------- Mohler (plain text files) ----------
const readLines = (file) => fs.readFileSync(file, "latin1").split(/\r?\n/).filter((line) => line.trim());
const byId = (lines) => Object.fromEntries(lines.map((line) => {
    const space = line.indexOf(" ");
    return [line.slice(0, space), clean(line.slice(space + 1))];
}));
const MOHLER_TEXT = byId(readLines(path.join(SOURCES, "mohler", "raw", "questions")));
const MOHLER_MODEL = byId(readLines(path.join(SOURCES, "mohler", "raw", "answers")));

function readMohlerQuestion(id) {
    const studentLines = readLines(path.join(SOURCES, "mohler", "raw", id)).map((line) => clean(line.slice(line.indexOf(" ") + 1)));
    const scores = readLines(path.join(SOURCES, "mohler", "scores", id, "ave")).map(Number); // average of 2 graders, 0-5
    const answers = studentLines.map((text, i) => ({ text, score: scores[i], ref: `mohler:${id}#${i + 1}` }));
    // Teacher score -> our labels: correct = 5 (full marks), partial = 2.5-4.5 (answers scored
    // 2.5-3.5 preferred), incorrect = 2 or less
    const between = (low, high) => answers.filter((a) => a.score >= low && a.score <= high);
    const tests = chooseTests({ correct: [between(5, 5)], partial: [between(2.5, 3.5), between(4, 4.5)], incorrect: [between(0, 2)] })
        .map(({ label, answer: a }) => ({ label, studentAnswer: a.text, humanScore: a.score, teacherFeedback: null, sourceRef: a.ref }));
    return {
        type: "short-answer", text: MOHLER_TEXT[id], answer: MOHLER_MODEL[id],
        explanation: "Model answer written by the course instructor (Mohler dataset, University of North Texas).",
        source: "mohler", sourceRef: `mohler:${id}`,
        avgScore: round(average(scores) / 5), // 0-5 -> 0-1 so both datasets use the same scale
        candidateTests: tests,
    };
}

// ---------- CS-Bench (JSON) ----------
const CSBENCH = new Map(
    ["en_test.json", "en_valid.json"]
        .flatMap((file) => JSON.parse(fs.readFileSync(path.join(SOURCES, "csbench", file), "utf8")))
        .map((row) => [row.ID, row])
);
// Clean the "( )" blank markers: after a finished question ("...? ( )") they are dropped,
// anywhere else they become "___" so the student sees where the answer fits
const tidyQuestion = (text) => clean(text)
    .replace(/([?.:])\s*\(\s*\)\s*\.?$/, "$1")
    .replace(/\(\s*\)/g, "___");

function readCsBench(id, expectedFormat) {
    const row = CSBENCH.get(id);
    if (!row || row.Format !== expectedFormat) throw new Error(`CS-Bench ${id} is not a ${expectedFormat} question`);
    if (expectedFormat === "Assertion") {
        const answer = row.Answer ? "True" : "False";
        return {
            type: "true-false", text: tidyQuestion(row.Question), answer,
            explanation: `This statement is ${answer.toLowerCase()}. (Question from CS-Bench.)`,
            source: "csbench", sourceRef: `csbench:${id}`,
        };
    }
    const correct = clean(row[row.Answer]);
    return {
        type: "multiple-choice", text: tidyQuestion(row.Question),
        options: seededShuffle(["A", "B", "C", "D"].map((letter) => clean(row[letter])), id),
        answer: correct,
        explanation: `The correct answer is: ${correct}. (Question from CS-Bench.)`,
        source: "csbench", sourceRef: `csbench:${id}`,
    };
}

// ---------- build the sets ----------
const quizzes = SETS.map((set) => {
    const shortAnswers = [...(set.saf ?? []).map(readSafQuestion), ...(set.mohler ?? []).map(readMohlerQuestion)];
    return {
        slug: set.slug, title: set.title, subject: set.subject, description: set.description,
        avgStudentScore: round(average(shortAnswers.map((q) => q.avgScore))),
        questions: [
            ...set.mc.map((id) => readCsBench(id, "Multiple-choice")),
            ...set.tf.map((id) => readCsBench(id, "Assertion")),
            ...shortAnswers,
        ],
    };
});

// Difficulty: rank the sets by how well real students did on their short answers
[...quizzes].sort((a, b) => b.avgStudentScore - a.avgStudentScore)
    .forEach((quiz, rank) => { quiz.difficulty = rank < 2 ? "easy" : rank < 4 ? "medium" : "hard"; });

// Evaluation set: per set, 5 short-answer questions spread across easy-to-hard,
// preferring questions that have a correct, a partial AND an incorrect real answer
for (const quiz of quizzes) {
    const shortAnswers = quiz.questions.filter((q) => q.type === "short-answer");
    const hasAllLabels = (q) => new Set(q.candidateTests.map((t) => t.label)).size === 3;
    const ranked = [...shortAnswers].sort((a, b) => b.avgScore - a.avgScore);
    const preferred = ranked.filter(hasAllLabels);
    const pool = preferred.length >= EVAL_QUESTIONS_PER_SET ? preferred : [...preferred, ...ranked.filter((q) => !hasAllLabels(q))];
    const step = pool.length / EVAL_QUESTIONS_PER_SET;
    const picked = new Set(Array.from({ length: EVAL_QUESTIONS_PER_SET }, (_, i) => pool[Math.floor(i * step)]));
    for (const q of shortAnswers) {
        q.tests = picked.has(q) ? q.candidateTests : [];
        delete q.candidateTests;
    }
}

fs.writeFileSync(path.join(DATA, "quizstack-questions.json"), JSON.stringify({
    generatedBy: "database/prepare-dataset.js",
    difficultyRule: "Sets are ranked by the average score real students got on their short-answer questions (0-1): 2 highest = easy, 2 middle = medium, 2 lowest = hard.",
    quizzes,
}, null, 2) + "\n");

// The labelled test set as a CSV file (opens in Excel), for the report and submission
const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const csv = [["set", "question_ref", "question", "student_answer", "human_label", "human_score", "answer_ref"].join(",")];
let testCount = 0;
for (const quiz of quizzes) {
    for (const q of quiz.questions.filter((x) => x.type === "short-answer")) {
        for (const t of q.tests) {
            testCount++;
            csv.push([quiz.title, q.sourceRef, q.text, t.studentAnswer, t.label, t.humanScore, t.sourceRef].map(csvCell).join(","));
        }
    }
}
fs.writeFileSync(path.join(DATA, "evaluation-set.csv"), csv.join("\n") + "\n");

for (const quiz of quizzes) {
    const count = (type) => quiz.questions.filter((q) => q.type === type).length;
    console.log(`${quiz.title.padEnd(42)} ${quiz.difficulty.padEnd(6)} students ${quiz.avgStudentScore}  MC ${count("multiple-choice")}  TF ${count("true-false")}  SA ${count("short-answer")}`);
}
console.log(`Wrote quizstack-questions.json and evaluation-set.csv (${testCount} labelled answers)`);
