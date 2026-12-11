// =========================================================
// Income & Expense Tracker - script.js
// Sections: 1. Setup  2. Storage  3. Validation  4. Calculations
//           5. Add / Delete  6. Rendering  7. Bonus features  8. Start
// =========================================================

// ---------- 1. SETUP: constants, state and DOM elements ----------
const STORAGE_KEY = "incomeExpenseTransactions";
const THEME_KEY = "incomeExpenseTheme";
const EXCHANGE_API_URL = "https://open.er-api.com/v6/latest/INR";
const MAX_AMOUNT = 10000000; // largest amount allowed in one transaction (1 crore)
const EMPTY_MESSAGE = "No transactions yet. Start by adding your first transaction!";

let transactions = [];    // all saved transactions live in this array
let exchangeRates = null; // filled by the exchange-rate API (bonus)

const form = document.getElementById("transactionForm");
const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");
const typeSelect = document.getElementById("type");
const categorySelect = document.getElementById("category");
const dateInput = document.getElementById("date");
const formError = document.getElementById("formError");
const formSuccess = document.getElementById("formSuccess");

// Each form field has an input and its own small error message
const fieldInputs = {
  description: descriptionInput,
  amount: amountInput,
  type: typeSelect,
  category: categorySelect,
  date: dateInput,
};
const fieldErrorElements = {
  description: document.getElementById("descriptionError"),
  amount: document.getElementById("amountError"),
  type: document.getElementById("typeError"),
  category: document.getElementById("categoryError"),
  date: document.getElementById("dateError"),
};

const totalIncomeEl = document.getElementById("totalIncome");
const totalExpensesEl = document.getElementById("totalExpenses");
const currentBalanceEl = document.getElementById("currentBalance");
const convertedBalanceEl = document.getElementById("convertedBalance");
const currencySelect = document.getElementById("currencySelect");

const transactionList = document.getElementById("transactionList");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");
const filterType = document.getElementById("filterType");
const filterCategory = document.getElementById("filterCategory");
const resultCount = document.getElementById("resultCount");

const categorySummary = document.getElementById("categorySummary");
const categoryEmpty = document.getElementById("categoryEmpty");
const overviewIncome = document.getElementById("overviewIncome");
const overviewExpenses = document.getElementById("overviewExpenses");
const incomeBar = document.getElementById("incomeBar");
const expenseBar = document.getElementById("expenseBar");
const savingsRate = document.getElementById("savingsRate");

const exportButton = document.getElementById("exportButton");
const themeToggle = document.getElementById("themeToggle");
const themeIcon = document.getElementById("themeIcon");
const themeText = document.getElementById("themeText");

// Formats a number as Indian Rupees, e.g. 1500 -> ₹1,500.00
const formatRupees = (amount) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount);

// Formats "2026-12-07" as "07 Dec 2026"
const formatDate = (dateString) =>
  new Date(dateString + "T00:00:00").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

// Stops user text from being treated as HTML (basic safety)
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])
  );

// Today's date as YYYY-MM-DD (default for the date field and its maximum)
const getTodayString = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
};

// ---------- 2. LOCALSTORAGE: save and load ----------
// Save transactions to the browser (converted to text with JSON.stringify)
const saveTransactions = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (error) {
    console.warn("Could not save to LocalStorage:", error);
  }
};

// Load transactions when the page opens (converted back with JSON.parse)
const loadTransactions = () => {
  try {
    const savedData = localStorage.getItem(STORAGE_KEY);
    const parsedData = savedData ? JSON.parse(savedData) : [];
    // Keep only well-formed records so damaged data cannot break the page
    transactions = Array.isArray(parsedData)
      ? parsedData.filter(
          (item) =>
            item &&
            typeof item.description === "string" &&
            typeof item.category === "string" &&
            typeof item.date === "string" &&
            (item.type === "income" || item.type === "expense") &&
            Number.isFinite(item.amount) &&
            Number.isFinite(item.id)
        )
      : [];
  } catch (error) {
    console.warn("Could not read LocalStorage, starting fresh:", error);
    transactions = [];
  }
};

// ---------- 3. VALIDATION ----------
// Returns an object with one message per invalid field.
// Empty object = form is valid. Example: { amount: "Amount is required." }
const validateForm = ({ description, amount, type, category, date }) => {
  const errors = {};

  const cleanDescription = description.trim();
  if (cleanDescription === "") {
    errors.description = "Description is required.";
  } else if (cleanDescription.length < 2) {
    errors.description = "Description must be at least 2 characters.";
  }

  const amountNumber = Number(amount);
  if (amount === "") {
    errors.amount = "Amount is required.";
  } else if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
    errors.amount = "Amount must be a positive number greater than 0.";
  } else if (amountNumber > MAX_AMOUNT) {
    errors.amount = `Amount cannot be more than ${formatRupees(MAX_AMOUNT)}.`;
  } else if (Math.round(amountNumber * 100) / 100 !== amountNumber) {
    errors.amount = "Amount can have at most 2 decimal places.";
  }

  if (type === "") errors.type = "Please select a transaction type.";
  if (category === "") errors.category = "Please select a category.";

  if (date === "") {
    errors.date = "Please choose a date.";
  } else if (date > getTodayString()) {
    errors.date = "Date cannot be in the future.";
  }

  return errors;
};

// Show a message under each invalid field and highlight it in red
const showFieldErrors = (errors) => {
  Object.keys(fieldInputs).forEach((field) => {
    const message = errors[field] || "";
    fieldErrorElements[field].textContent = message;
    fieldInputs[field].classList.toggle("input-invalid", message !== "");
  });

  formError.textContent = "Please fix the highlighted fields.";
  formError.hidden = false;
  formSuccess.hidden = true;
};

// Clear the error of one field (used while the user is typing)
const clearFieldError = (field) => {
  fieldErrorElements[field].textContent = "";
  fieldInputs[field].classList.remove("input-invalid");
};

const clearAllErrors = () => {
  Object.keys(fieldInputs).forEach(clearFieldError);
  formError.textContent = "";
  formError.hidden = true;
};

const showSuccess = (message) => {
  formSuccess.textContent = message;
  formSuccess.hidden = false;
  setTimeout(() => {
    formSuccess.hidden = true;
  }, 3000);
};

// ---------- 4. CALCULATIONS (using filter + reduce) ----------
const calculateTotalIncome = () =>
  transactions
    .filter((item) => item.type === "income")
    .reduce((total, item) => total + item.amount, 0);

const calculateTotalExpenses = () =>
  transactions
    .filter((item) => item.type === "expense")
    .reduce((total, item) => total + item.amount, 0);

const calculateBalance = () => calculateTotalIncome() - calculateTotalExpenses();

// ---------- 5. ADD AND DELETE ----------
const addTransaction = (event) => {
  event.preventDefault(); // stop the page from reloading

  const values = {
    description: descriptionInput.value,
    amount: amountInput.value,
    type: typeSelect.value,
    category: categorySelect.value,
    date: dateInput.value,
  };

  const errors = validateForm(values);
  if (Object.keys(errors).length > 0) {
    showFieldErrors(errors);
    return;
  }

  // Destructuring: pull the values out of the object
  const { description, amount, type, category, date } = values;
  const newTransaction = {
    id: Date.now(), // unique number used to find it again for deleting
    description: description.trim(),
    amount: Number(amount),
    type,
    category,
    date,
  };

  transactions.push(newTransaction);
  saveTransactions();
  updateDashboard();

  clearAllErrors();
  form.reset();
  dateInput.value = getTodayString();
  showSuccess("Transaction added successfully!");
};

const deleteTransaction = (id) => {
  // Keep every transaction EXCEPT the one with this id
  transactions = transactions.filter((item) => item.id !== id);
  saveTransactions();
  updateDashboard();
};

// ---------- 6. RENDERING ----------
// Newest first: sort by date, then by id for same-day entries
const getSortedTransactions = () =>
  [...transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

// Apply the "Show" and "Category" filters to the sorted list
const getFilteredTransactions = () => {
  const typeFilter = filterType.value;
  const categoryFilter = filterCategory.value;

  return getSortedTransactions().filter(
    ({ type, category }) =>
      (typeFilter === "all" || type === typeFilter) &&
      (categoryFilter === "all" || category === categoryFilter)
  );
};

const renderTransactions = () => {
  const visible = getFilteredTransactions();

  exportButton.disabled = transactions.length === 0;

  // Small line such as "Showing 2 of 5 transactions"
  resultCount.hidden = transactions.length === 0;
  resultCount.textContent = `Showing ${visible.length} of ${transactions.length} transactions`;

  if (visible.length === 0) {
    transactionList.innerHTML = "";
    emptyMessage.textContent =
      transactions.length === 0 ? EMPTY_MESSAGE : "No transactions match the selected filters.";
    emptyState.hidden = false;
    return;
  }

  emptyState.hidden = true;

  transactionList.innerHTML = visible
    .map(({ id, description, amount, type, category, date }) => {
      const sign = type === "income" ? "+" : "-";
      return `
        <li class="transaction-item ${type}">
          <div class="transaction-info">
            <p class="transaction-description">${escapeHtml(description)}</p>
            <div class="transaction-meta">
              <span>${escapeHtml(category)}</span>
              <span>${formatDate(date)}</span>
              <span class="badge ${type}">${type === "income" ? "Income" : "Expense"}</span>
            </div>
          </div>
          <p class="transaction-amount ${type}">${sign}${formatRupees(amount)}</p>
          <button type="button" class="btn btn-delete" data-id="${id}" aria-label="Delete ${escapeHtml(description)}">Delete</button>
        </li>`;
    })
    .join("");
};

const renderSummaryCards = () => {
  const balance = calculateBalance();

  totalIncomeEl.textContent = formatRupees(calculateTotalIncome());
  totalExpensesEl.textContent = formatRupees(calculateTotalExpenses());
  currentBalanceEl.textContent = formatRupees(balance);

  // Green for zero/positive balance, red for negative
  currentBalanceEl.classList.toggle("balance-positive", balance >= 0);
  currentBalanceEl.classList.toggle("balance-negative", balance < 0);
};

// Bonus: Income vs Expenses bars and savings message
const renderOverviewChart = () => {
  const income = calculateTotalIncome();
  const expenses = calculateTotalExpenses();
  const largest = Math.max(income, expenses);

  overviewIncome.textContent = formatRupees(income);
  overviewExpenses.textContent = formatRupees(expenses);

  // The bigger value fills the bar; the other is shown in proportion
  incomeBar.style.width = largest > 0 ? `${(income / largest) * 100}%` : "0%";
  expenseBar.style.width = largest > 0 ? `${(expenses / largest) * 100}%` : "0%";

  if (income === 0 && expenses === 0) {
    savingsRate.textContent = "Add transactions to see how much you save.";
  } else if (income === 0) {
    savingsRate.textContent = "You have expenses but no income recorded yet.";
  } else if (expenses > income) {
    savingsRate.textContent = `Expenses are ${formatRupees(expenses - income)} more than your income.`;
  } else {
    const rate = ((income - expenses) / income) * 100;
    savingsRate.textContent = `You are saving ${rate.toFixed(0)}% of your income.`;
  }
};

// Bonus: expense total for each category + simple CSS bar chart
const renderCategorySummary = () => {
  const expenses = transactions.filter((item) => item.type === "expense");

  // reduce() builds an object like { Food: 500, Travel: 200 }
  const totalsByCategory = expenses.reduce((totals, { category, amount }) => {
    totals[category] = (totals[category] || 0) + amount;
    return totals;
  }, {});

  const entries = Object.entries(totalsByCategory).sort((a, b) => b[1] - a[1]);
  const totalExpenses = calculateTotalExpenses();

  categoryEmpty.hidden = entries.length > 0;

  categorySummary.innerHTML = entries
    .map(([category, amount]) => {
      const percent = totalExpenses > 0 ? (amount / totalExpenses) * 100 : 0;
      return `
        <li>
          <div class="category-top">
            <span>${escapeHtml(category)}</span>
            <span>${formatRupees(amount)} <span class="category-percent">(${percent.toFixed(0)}%)</span></span>
          </div>
          <div class="bar-track"><div class="bar-fill" data-percent="${percent}"></div></div>
        </li>`;
    })
    .join("");

  // Set bar widths from JavaScript (keeps inline CSS out of the HTML)
  categorySummary.querySelectorAll(".bar-fill").forEach((bar) => {
    bar.style.width = `${bar.dataset.percent}%`;
  });
};

// One function that refreshes everything on the screen
const updateDashboard = () => {
  renderSummaryCards();
  renderOverviewChart();
  renderTransactions();
  renderCategorySummary();
  updateConvertedBalance();
};

// Event delegation: one listener on the list handles every Delete button
const handleListClick = (event) => {
  const deleteButton = event.target.closest(".btn-delete");
  if (!deleteButton) return;
  deleteTransaction(Number(deleteButton.dataset.id));
};

// When the user edits a field, remove that field's error straight away
const handleFormInput = (event) => {
  const field = event.target.id;
  if (fieldInputs[field]) clearFieldError(field);
};

// ---------- 7. BONUS FEATURES ----------
// 7a. Dark / Light mode
const applyTheme = (theme) => {
  document.documentElement.setAttribute("data-theme", theme);
  const isDark = theme === "dark";
  themeIcon.textContent = isDark ? "☀️" : "🌙";
  themeText.textContent = isDark ? "Light" : "Dark";
};

const toggleTheme = () => {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (error) {
    console.warn("Could not save theme:", error);
  }
};

const loadTheme = () => {
  let savedTheme = "light";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "light";
  } catch (error) {
    console.warn("Could not read theme:", error);
  }
  applyTheme(savedTheme === "dark" ? "dark" : "light");
};

// 7b. Export CSV (exports ALL transactions, not only the filtered ones)
const exportToCSV = () => {
  if (transactions.length === 0) return;

  const header = ["Date", "Description", "Category", "Type", "Amount (INR)"];
  // Wrap text in quotes so commas inside descriptions do not break the file
  const quote = (value) => `"${String(value).replace(/"/g, '""')}"`;

  const rows = getSortedTransactions().map(({ date, description, category, type, amount }) =>
    [date, quote(description), category, type, amount].join(",")
  );

  const csvText = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "transactions.csv";
  link.click();
  URL.revokeObjectURL(url);
};

// 7c. Exchange rate API (fetch + async/await). Failure never breaks the app.
const fetchExchangeRates = async () => {
  try {
    const response = await fetch(EXCHANGE_API_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data.rates) throw new Error("No rates in response");
    exchangeRates = data.rates;
  } catch (error) {
    console.warn("Exchange rate API unavailable:", error.message);
    exchangeRates = null;
  }
  updateConvertedBalance();
};

const updateConvertedBalance = () => {
  const currency = currencySelect.value;

  if (!exchangeRates || !exchangeRates[currency]) {
    convertedBalanceEl.textContent = exchangeRates === null ? "Rate unavailable" : "Loading rate...";
    return;
  }

  const converted = calculateBalance() * exchangeRates[currency];
  convertedBalanceEl.textContent = `≈ ${new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(converted)}`;
};

// ---------- 8. START THE APP ----------
form.addEventListener("submit", addTransaction);
form.addEventListener("input", handleFormInput);
form.addEventListener("change", handleFormInput); // dropdowns fire "change"
transactionList.addEventListener("click", handleListClick);
filterType.addEventListener("change", renderTransactions);
filterCategory.addEventListener("change", renderTransactions);
exportButton.addEventListener("click", exportToCSV);
themeToggle.addEventListener("click", toggleTheme);
currencySelect.addEventListener("change", updateConvertedBalance);

loadTheme();
loadTransactions();
dateInput.value = getTodayString();
dateInput.max = getTodayString(); // browser also blocks future dates
updateDashboard();
fetchExchangeRates(); // bonus, runs in the background