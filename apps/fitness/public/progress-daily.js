// Local test fixture for the Progress tab.
// Synthetic Apple Watch-shaped days for Richie and Austin.
// Not a live Health sync, and not another member's stored document.
const DAILY_PROGRESS_FIXTURE = {
  source: "Local test fixture · Apple Watch sample. Not a live Health sync.",
  stepGoal: 10000,
  people: [
    {
      id: "richie",
      firstName: "Richie",
      days: [
        {
          date: "2026-12-04",
          calories: { active: 684, resting: 1712 },
          steps: 11240,
          workouts: [
            {
              type: "Traditional Strength Training",
              durationMin: 46,
              activeKcal: 312,
              avgHr: 128,
              endTime: "6:18 PM",
            },
            {
              type: "Outdoor Walk",
              durationMin: 22,
              activeKcal: 96,
              avgHr: 104,
              endTime: "12:40 PM",
            },
          ],
        },
        {
          date: "2026-12-02",
          calories: { active: 498, resting: 1694 },
          steps: 7340,
          workouts: [
            {
              type: "Outdoor Run",
              durationMin: 28,
              activeKcal: 268,
              avgHr: 149,
              endTime: "6:55 AM",
            },
          ],
        },
        {
          date: "2026-11-30",
          calories: { active: 552, resting: 1744 },
          steps: 9812,
          workouts: [
            {
              type: "Functional Strength Training",
              durationMin: 38,
              activeKcal: 241,
              avgHr: 121,
              endTime: "5:47 PM",
            },
          ],
        },
      ],
    },
    {
      id: "austin",
      firstName: "Austin",
      days: [
        {
          date: "2026-12-04",
          calories: { active: 890, resting: 1920 },
          steps: 14680,
          workouts: [
            {
              type: "Indoor Cycle",
              durationMin: 40,
              activeKcal: 420,
              avgHr: 141,
              endTime: "7:05 AM",
            },
            {
              type: "Traditional Strength Training",
              durationMin: 35,
              activeKcal: 210,
              avgHr: 116,
              endTime: "6:30 PM",
            },
          ],
        },
        {
          date: "2026-12-03",
          calories: { active: 210, resting: 1888 },
          steps: 4120,
          workouts: [],
        },
        {
          date: "2026-11-30",
          calories: { active: 640, resting: 1902 },
          steps: 10040,
          workouts: [
            {
              type: "Tennis",
              durationMin: 74,
              activeKcal: 510,
              avgHr: 136,
              endTime: "8:12 PM",
            },
          ],
        },
      ],
    },
  ],
};

const DAILY_PROGRESS_WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAILY_PROGRESS_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

function freezeDailyProgress(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(freezeDailyProgress);
  return Object.freeze(value);
}

freezeDailyProgress(DAILY_PROGRESS_FIXTURE);

const dailyProgressState = {
  personId: "richie",
  open: Object.create(null),
};

function getDailyProgressFixture() {
  return DAILY_PROGRESS_FIXTURE;
}

function getDailyProgressPerson(personId) {
  return (
    DAILY_PROGRESS_FIXTURE.people.find((person) => person.id === personId) ||
    DAILY_PROGRESS_FIXTURE.people[0]
  );
}

function formatDailyProgressDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
  if (!match) return String(isoDate || "");
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(Number(match[1]), month - 1, day));
  if (Number.isNaN(utc.getTime()) || utc.getUTCDate() !== day) return String(isoDate);
  return `${DAILY_PROGRESS_WEEKDAYS[utc.getUTCDay()]} ${DAILY_PROGRESS_MONTHS[month - 1]} ${day}`;
}

function formatDailyProgressCount(value) {
  return Math.round(Number(value) || 0).toLocaleString("en-US");
}

// `instanceof Date` is false when the Date was created in another realm,
// which is how the Vitest vm sandbox calls this. The brand tag is shared.
function isDailyProgressDate(value) {
  return (
    Object.prototype.toString.call(value) === "[object Date]" && !Number.isNaN(value.getTime())
  );
}

// Local calendar day as YYYY-MM-DD. Uses local date parts so a UTC
// conversion cannot move the label across midnight. A missing or invalid
// date falls back to the local clock.
function localDailyProgressDate(date) {
  const value = isDailyProgressDate(date) ? date : new Date();
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dailyProgressWorkoutTitle(isoDate, sessionCount, today) {
  const todayKey = today || localDailyProgressDate();
  const noun = sessionCount === 1 ? "Apple Watch workout" : "Apple Watch workouts";
  return isoDate === todayKey ? `Today's ${noun}` : noun;
}

function dailyProgressStepPercent(steps, goal) {
  const safeGoal = Number(goal) > 0 ? Number(goal) : 10000;
  const value = Math.max(0, Number(steps) || 0);
  return Math.min(100, Math.round((value / safeGoal) * 100));
}

function summarizeDailyProgressDay(day) {
  const workouts = Array.isArray(day?.workouts) ? day.workouts : [];
  const active = Math.max(0, Math.round(Number(day?.calories?.active) || 0));
  const resting = Math.max(0, Math.round(Number(day?.calories?.resting) || 0));
  const minutes = workouts.reduce(
    (sum, workout) => sum + Math.max(0, Math.round(Number(workout?.durationMin) || 0)),
    0,
  );
  return {
    active,
    resting,
    total: active + resting,
    steps: Math.max(0, Math.round(Number(day?.steps) || 0)),
    sessions: workouts.length,
    minutes,
    workouts,
  };
}

function dailyProgressDaysNewestFirst(person) {
  return [...(person?.days || [])].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function escapeDailyProgressText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderDailyProgressWorkout(workout) {
  const minutes = Math.max(0, Math.round(Number(workout?.durationMin) || 0));
  const kcal = Math.max(0, Math.round(Number(workout?.activeKcal) || 0));
  const hr = Math.max(0, Math.round(Number(workout?.avgHr) || 0));
  const parts = [
    `${formatDailyProgressCount(minutes)} min`,
    `${formatDailyProgressCount(kcal)} active kcal`,
  ];
  if (hr) parts.push(`${formatDailyProgressCount(hr)} bpm`);
  if (workout?.endTime) {
    parts.push(`<span class="daily-nowrap">Ended ${escapeDailyProgressText(workout.endTime)}</span>`);
  }
  return `
    <div class="daily-workout">
      <h4>${escapeDailyProgressText(workout?.type || "Workout")}</h4>
      <p class="daily-meta">${parts.join(" · ")}</p>
    </div>
  `;
}

function dailyProgressPanelId(personId, date) {
  const id = String(personId || "").replace(/[^a-z0-9_-]/gi, "");
  const day = String(date || "").replace(/[^0-9-]/g, "");
  return `daily-day-${id}-${day}`;
}

function renderDailyProgressDays(person, openMap, today) {
  const goal = DAILY_PROGRESS_FIXTURE.stepGoal;
  const source = escapeDailyProgressText(DAILY_PROGRESS_FIXTURE.source);
  const open = openMap || {};
  const todayKey = today || localDailyProgressDate();
  return dailyProgressDaysNewestFirst(person)
    .map((day) => {
      const summary = summarizeDailyProgressDay(day);
      const key = `${person.id}:${day.date}`;
      const expanded = Boolean(open[key]);
      const heading = formatDailyProgressDate(day.date);
      const percent = dailyProgressStepPercent(summary.steps, goal);
      const clampedSteps = Math.min(summary.steps, goal);
      const panelId = dailyProgressPanelId(person.id, day.date);
      const workoutTitle = escapeDailyProgressText(
        dailyProgressWorkoutTitle(day.date, summary.sessions, todayKey),
      );
      const sessionUnit = summary.sessions === 1 ? "session" : "sessions";
      const workoutsMarkup = summary.sessions
        ? summary.workouts.map(renderDailyProgressWorkout).join("")
        : `<p class="daily-meta">No Apple Watch workout</p>`;
      return `
        <article class="daily-day${expanded ? "" : " is-collapsed"}" data-date="${escapeDailyProgressText(day.date)}">
          <button class="daily-day-toggle" type="button" aria-expanded="${expanded ? "true" : "false"}" aria-controls="${panelId}" data-day-key="${escapeDailyProgressText(key)}">
            <span class="daily-day-date">${heading}</span>
            <span class="daily-day-summary">Daily summary</span>
            <span class="daily-day-chevron" aria-hidden="true"></span>
          </button>
          <div class="daily-day-body" id="${panelId}"${expanded ? "" : " hidden"}>
            <div class="daily-card-grid">
              <article class="daily-card">
                <p class="eyebrow">Calories burned</p>
                <p class="daily-stat">${formatDailyProgressCount(summary.total)}<span class="daily-stat-unit">kcal</span></p>
                <p class="daily-meta">Active ${formatDailyProgressCount(summary.active)} kcal · Resting ${formatDailyProgressCount(summary.resting)} kcal</p>
              </article>
              <article class="daily-card">
                <p class="eyebrow">Steps</p>
                <p class="daily-stat">${formatDailyProgressCount(summary.steps)}</p>
                <div class="bar-track daily-steps-track" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${clampedSteps}" aria-valuetext="${formatDailyProgressCount(summary.steps)} of ${formatDailyProgressCount(goal)}" aria-label="Steps toward ${formatDailyProgressCount(goal)}">
                  <span style="width: ${percent}%"></span>
                </div>
                <p class="daily-meta">${formatDailyProgressCount(summary.steps)} of ${formatDailyProgressCount(goal)}</p>
              </article>
            </div>
            <article class="daily-card">
              <p class="eyebrow">${workoutTitle}</p>
              ${workoutsMarkup}
            </article>
            <article class="daily-card">
              <p class="eyebrow">Apple Watch sessions</p>
              <p class="daily-stat">${formatDailyProgressCount(summary.sessions)}<span class="daily-stat-unit">${sessionUnit}</span></p>
              <p class="daily-meta">${formatDailyProgressCount(summary.minutes)} min total</p>
            </article>
            <p class="daily-source">${source}</p>
          </div>
        </article>
      `;
    })
    .join("");
}

function selectDailyProgressPerson(personId) {
  const person = getDailyProgressPerson(personId);
  if (!person || typeof document === "undefined") return;
  dailyProgressState.personId = person.id;
  const prefix = `${person.id}:`;
  const hasOpen = dailyProgressDaysNewestFirst(person).some((day) => dailyProgressState.open[prefix + day.date]);
  if (!hasOpen) {
    const newest = dailyProgressDaysNewestFirst(person)[0];
    if (newest) dailyProgressState.open[prefix + newest.date] = true;
  }
  const title = document.querySelector("#progress-title");
  if (title) title.textContent = person.firstName;
  document.querySelectorAll(".daily-person-tab").forEach((tab) => {
    const selected = tab.dataset.person === person.id;
    tab.setAttribute("aria-selected", selected ? "true" : "false");
    tab.tabIndex = selected ? 0 : -1;
  });
  const panel = document.querySelector("#daily-progress");
  if (!panel) return;
  panel.setAttribute("aria-labelledby", `daily-tab-${person.id}`);
  panel.innerHTML = renderDailyProgressDays(person, dailyProgressState.open);
}

function toggleDailyProgressDay(button) {
  const key = button?.dataset?.dayKey;
  if (!key) return;
  const expanded = button.getAttribute("aria-expanded") === "true";
  const next = !expanded;
  if (next) dailyProgressState.open[key] = true;
  else delete dailyProgressState.open[key];
  button.setAttribute("aria-expanded", next ? "true" : "false");
  const body = document.getElementById(button.getAttribute("aria-controls") || "");
  if (body) body.hidden = !next;
  button.closest(".daily-day")?.classList.toggle("is-collapsed", !next);
}

function initDailyProgress() {
  const root = document.querySelector("#daily-progress");
  const tabs = document.querySelector("#daily-person-tabs");
  if (!root || !tabs || root.dataset.ready === "1") return;
  root.dataset.ready = "1";
  tabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-person]");
    if (!tab || !tabs.contains(tab)) return;
    selectDailyProgressPerson(tab.dataset.person);
  });
  tabs.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const tabButtons = [...tabs.querySelectorAll("[role='tab']")];
    const index = tabButtons.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % tabButtons.length
        : (index - 1 + tabButtons.length) % tabButtons.length;
    tabButtons[next].focus();
    selectDailyProgressPerson(tabButtons[next].dataset.person);
  });
  root.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-day-key]");
    if (!toggle || !root.contains(toggle)) return;
    toggleDailyProgressDay(toggle);
  });
  selectDailyProgressPerson(dailyProgressState.personId);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDailyProgress);
  } else {
    initDailyProgress();
  }
}
