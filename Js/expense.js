/* =====================================================
   JR FASHION POS
   EXPENSE MANAGEMENT JAVASCRIPT
   ===================================================== */

document.addEventListener("DOMContentLoaded", () => {

    /* =================================================
       ELEMENTS
    ================================================= */

    const $ = (id) => document.getElementById(id);

    const backButton = $("backButton");
    const searchButton = $("searchButton");
    const searchContainer = $("searchContainer");
    const searchInput = $("searchInput");
    const closeSearch = $("closeSearch");

    const totalExpense = $("totalExpense");
    const todayExpense = $("todayExpense");
    const monthExpense = $("monthExpense");
    const expenseCount = $("expenseCount");
    const averageExpense = $("averageExpense");
    const expenseListCount = $("expenseListCount");

    const expenseList = $("expenseList");
    const emptyState = $("emptyState");
    const emptyAddExpense = $("emptyAddExpense");

    const addExpenseButton = $("addExpenseButton");

    const expenseModal = $("expenseModal");
    const modalClose = $("modalClose");
    const cancelExpense = $("cancelExpense");
    const modalTitle = $("modalTitle");

    const expenseForm = $("expenseForm");
    const expenseId = $("expenseId");
    const expenseName = $("expenseName");
    const expenseCategory = $("expenseCategory");
    const expenseAmount = $("expenseAmount");
    const expenseDate = $("expenseDate");
    const expenseNote = $("expenseNote");

    const deleteModal = $("deleteModal");
    const cancelDelete = $("cancelDelete");
    const confirmDelete = $("confirmDelete");


    /* =================================================
       STORAGE KEY
    ================================================= */

    const STORAGE_KEY = "jr_pos_expenses";


    /* =================================================
       DATA
    ================================================= */

    let expenses = [];
    let deleteId = null;


    /* =================================================
       LOAD DATA
    ================================================= */

    function loadExpenses() {

        try {

            const saved = localStorage.getItem(STORAGE_KEY);

            if (saved) {

                const data = JSON.parse(saved);

                if (Array.isArray(data)) {
                    expenses = data;
                } else {
                    expenses = [];
                }

            } else {

                expenses = [];

            }

        } catch (error) {

            console.error("Expense load error:", error);

            expenses = [];

        }

    }


    /* =================================================
       SAVE DATA
    ================================================= */

    function saveExpenses() {

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(expenses)
        );

    }


    /* =================================================
       CURRENCY
    ================================================= */

    function money(value) {

        const number = Number(value) || 0;

        return "৳" + number.toLocaleString("en-BD", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    }


    /* =================================================
       DATE HELPERS
    ================================================= */

    function getToday() {

        const date = new Date();

        const year = date.getFullYear();
        const month = String(
            date.getMonth() + 1
        ).padStart(2, "0");

        const day = String(
            date.getDate()
        ).padStart(2, "0");

        return `${year}-${month}-${day}`;

    }


    function isToday(dateString) {

        return dateString === getToday();

    }


    function isThisMonth(dateString) {

        if (!dateString) return false;

        const date = new Date(dateString + "T00:00:00");
        const now = new Date();

        return (
            date.getFullYear() === now.getFullYear() &&
            date.getMonth() === now.getMonth()
        );

    }


    function formatDate(dateString) {

        if (!dateString) return "-";

        const date = new Date(
            dateString + "T00:00:00"
        );

        return date.toLocaleDateString(
            "en-GB",
            {
                day: "2-digit",
                month: "short",
                year: "numeric"
            }
        );

    }


    /* =================================================
       ESCAPE HTML
    ================================================= */

    function escapeHTML(value) {

        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }


    /* =================================================
       UPDATE SUMMARY
    ================================================= */

    function updateSummary(list = expenses) {

        list = filterExpensesByDate(list);

        const total = list.reduce(
            (sum, item) =>
                sum + (Number(item.amount) || 0),
            0
        );


        const today = list.reduce(
            (sum, item) => {

                if (isToday(item.date)) {
                    return sum + (Number(item.amount) || 0);
                }

                return sum;

            },
            0
        );


        const month = list.reduce(
            (sum, item) => {

                if (isThisMonth(item.date)) {
                    return sum + (Number(item.amount) || 0);
                }

                return sum;

            },
            0
        );


        const count = list.length;


        const average =
            count > 0
                ? total / count
                : 0;


        totalExpense.textContent = money(total);

        todayExpense.textContent = money(today);

        monthExpense.textContent = money(month);

        expenseCount.textContent = count;

        averageExpense.textContent = money(average);

        expenseListCount.textContent =
            `${count} Record${count !== 1 ? "s" : ""}`;

    }


    /* =================================================
       RENDER LIST
    ================================================= */

    function renderExpenses(list = expenses) {

        list = filterExpensesByDate(list);
        updateSummary(list);
        expenseList.innerHTML = "";


        if (!list.length) {

            emptyState.style.display = "flex";

            return;

        }


        emptyState.style.display = "none";


        list.sort(
            (a, b) => {

                const dateA =
                    new Date(a.date || 0).getTime();

                const dateB =
                    new Date(b.date || 0).getTime();

                return dateB - dateA;

            }
        );


        list.forEach((expense) => {

            const card =
                document.createElement("div");

            card.className = "expense-item";

            card.dataset.id = expense.id;


            card.innerHTML = `

                <div class="expense-item-left">

                    <div class="expense-item-icon">

                        <span class="material-icons">
                            ${getCategoryIcon(expense.category)}
                        </span>

                    </div>


                    <div class="expense-item-info">

                        <h3>
                            ${escapeHTML(expense.name)}
                        </h3>

                        <p>
                            ${escapeHTML(expense.category)}
                        </p>

                        <span>
                            ${formatDate(expense.date)}
                        </span>

                    </div>

                </div>


                <div class="expense-item-right">

                    <strong>
                        ${money(expense.amount)}
                    </strong>


                    <div class="expense-actions">

                        <button
                            type="button"
                            class="edit-expense"
                            data-id="${expense.id}"
                            aria-label="Edit">

                            <span class="material-icons">
                                edit
                            </span>

                        </button>


                        <button
                            type="button"
                            class="delete-expense"
                            data-id="${expense.id}"
                            aria-label="Delete">

                            <span class="material-icons">
                                delete_outline
                            </span>

                        </button>

                    </div>

                </div>

            `;


            expenseList.appendChild(card);

        });

    }


    /* =================================================
       CATEGORY ICON
    ================================================= */

    function getCategoryIcon(category) {

        const icons = {

            Rent: "home",

            Electricity: "bolt",

            Water: "water_drop",

            Internet: "wifi",

            Transport: "directions_car",

            Salary: "badge",

            Marketing: "campaign",

            Shop: "store",

            Food: "restaurant",

            Other: "receipt_long"

        };


        return icons[category] || "receipt_long";

    }


    /* =================================================
       OPEN ADD MODAL
    ================================================= */

    function openAddModal() {

        expenseForm.reset();

        expenseId.value = "";

        modalTitle.textContent = "Add Expense";

        expenseDate.value = getToday();

        expenseModal.classList.add("show");

        document.body.classList.add("modal-open");

        setTimeout(() => {

            expenseName.focus();

        }, 100);

    }


    /* =================================================
       OPEN EDIT MODAL
    ================================================= */

    function openEditModal(id) {

        const expense =
            expenses.find(
                item => String(item.id) === String(id)
            );


        if (!expense) return;


        expenseId.value = expense.id;

        expenseName.value = expense.name || "";

        expenseCategory.value =
            expense.category || "";

        expenseAmount.value =
            expense.amount || "";

        expenseDate.value =
            expense.date || getToday();

        expenseNote.value =
            expense.note || "";


        modalTitle.textContent = "Edit Expense";

        expenseModal.classList.add("show");

        document.body.classList.add("modal-open");

    }


    /* =================================================
       CLOSE ADD/EDIT MODAL
    ================================================= */

    function closeExpenseModal() {

        expenseModal.classList.remove("show");

        document.body.classList.remove("modal-open");

        expenseForm.reset();

        expenseId.value = "";

    }


    /* =================================================
       SAVE EXPENSE
    ================================================= */

    function handleSaveExpense(event) {

        event.preventDefault();


        const name =
            expenseName.value.trim();

        const category =
            expenseCategory.value;

        const amount =
            Number(expenseAmount.value);

        const date =
            expenseDate.value;

        const note =
            expenseNote.value.trim();


        if (!name) {

            alert("Please enter expense name.");

            expenseName.focus();

            return;

        }


        if (!category) {

            alert("Please select a category.");

            expenseCategory.focus();

            return;

        }


        if (!amount || amount <= 0) {

            alert("Please enter a valid amount.");

            expenseAmount.focus();

            return;

        }


        if (!date) {

            alert("Please select a date.");

            expenseDate.focus();

            return;

        }


        /* =============================================
           EDIT
        ============================================= */

        if (expenseId.value) {

            const index =
                expenses.findIndex(
                    item =>
                        String(item.id) ===
                        String(expenseId.value)
                );


            if (index !== -1) {

                expenses[index] = {

                    ...expenses[index],

                    name,

                    category,

                    amount,

                    date,

                    note,

                    updatedAt:
                        new Date().toISOString()

                };

            }

        }


        /* =============================================
           ADD
        ============================================= */

        else {

            const newExpense = {

                id:
                    "EXP-" +
                    Date.now() +
                    "-" +
                    Math.floor(
                        Math.random() * 1000
                    ),

                name,

                category,

                amount,

                date,

                note,

                createdAt:
                    new Date().toISOString()

            };


            expenses.unshift(newExpense);

        }


        saveExpenses();

        closeExpenseModal();

        updateSummary(expenses);

        renderExpenses(expenses);

    }


    /* =================================================
       DELETE MODAL
    ================================================= */

    function openDeleteModal(id) {

        deleteId = id;

        deleteModal.classList.add("show");

        document.body.classList.add("modal-open");

    }


    function closeDeleteModal() {

        deleteId = null;

        deleteModal.classList.remove("show");

        document.body.classList.remove("modal-open");

    }


    /* =================================================
       CONFIRM DELETE
    ================================================= */

    function handleDelete() {

        if (!deleteId) return;


        expenses =
            expenses.filter(
                item =>
                    String(item.id) !==
                    String(deleteId)
            );


        saveExpenses();

        closeDeleteModal();

        updateSummary(expenses);

        renderExpenses(expenses);

    }



    function setupExpenseDateFilter() {
        const apply = () => {
            const from = $("expenseFromDate")?.value || "";
            const to = $("expenseToDate")?.value || "";
            if (from && to && from > to) { alert("From date must be before or equal to To date."); return; }
            const summary = $("expenseDateFilterSummary");
            if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
            searchExpenses();
        };
        $("expenseApplyDateFilter")?.addEventListener("click", apply);
        $("expenseClearDateFilter")?.addEventListener("click", () => { $("expenseFromDate").value = ""; $("expenseToDate").value = ""; apply(); });
    }

    function filterExpensesByDate(list) {
        const from = $("expenseFromDate")?.value || "";
        const to = $("expenseToDate")?.value || "";
        const summary = $("expenseDateFilterSummary");
        if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
        return (list || []).filter(item => { const day = String(item.date || "").slice(0,10); return (!from || (day && day >= from)) && (!to || (day && day <= to)); });
    }

    /* =================================================
       SEARCH
    ================================================= */

    function searchExpenses() {

        const keyword =
            searchInput.value
                .trim()
                .toLowerCase();


        if (!keyword) {

            updateSummary(expenses);

            renderExpenses(expenses);

            return;

        }


        const filtered =
            expenses.filter(item => {

                const name =
                    String(item.name || "")
                        .toLowerCase();

                const category =
                    String(item.category || "")
                        .toLowerCase();

                const note =
                    String(item.note || "")
                        .toLowerCase();

                const date =
                    String(item.date || "")
                        .toLowerCase();


                return (
                    name.includes(keyword) ||
                    category.includes(keyword) ||
                    note.includes(keyword) ||
                    date.includes(keyword)
                );

            });


        updateSummary(filtered);

        renderExpenses(filtered);

    }


    /* =================================================
       OPEN SEARCH
    ================================================= */

    function openSearch() {

        searchContainer.classList.add("show");

        searchInput.focus();

    }


    /* =================================================
       CLOSE SEARCH
    ================================================= */

    function hideSearch() {

        searchContainer.classList.remove("show");

        searchInput.value = "";

        updateSummary(expenses);

        renderExpenses(expenses);

    }


    /* =================================================
       BACK BUTTON
    ================================================= */

    function goBack() {

        if (
            expenseModal.classList.contains("show")
        ) {

            closeExpenseModal();

            return;

        }


        if (
            deleteModal.classList.contains("show")
        ) {

            closeDeleteModal();

            return;

        }


        if (
            searchContainer.classList.contains("show")
        ) {

            hideSearch();

            return;

        }


        if (window.history.length > 1) {

            window.history.back();

        } else {

            window.location.href =
                "dashboard.html";

        }

    }


    /* =================================================
       REFRESH
    ================================================= */

    function refreshPage() {

        loadExpenses();

        setupExpenseDateFilter();

        updateSummary(expenses);

        renderExpenses(expenses);

    }


    /* =================================================
       EVENT LISTENERS
    ================================================= */

    if (backButton) {

        backButton.addEventListener(
            "click",
            goBack
        );

    }


    if (searchButton) {

        searchButton.addEventListener(
            "click",
            openSearch
        );

    }


    if (closeSearch) {

        closeSearch.addEventListener(
            "click",
            hideSearch
        );

    }


    if (searchInput) {

        searchInput.addEventListener(
            "input",
            searchExpenses
        );

    }


    if (addExpenseButton) {

        addExpenseButton.addEventListener(
            "click",
            openAddModal
        );

    }


    if (emptyAddExpense) {

        emptyAddExpense.addEventListener(
            "click",
            openAddModal
        );

    }


    if (modalClose) {

        modalClose.addEventListener(
            "click",
            closeExpenseModal
        );

    }


    if (cancelExpense) {

        cancelExpense.addEventListener(
            "click",
            closeExpenseModal
        );

    }


    if (expenseForm) {

        expenseForm.addEventListener(
            "submit",
            handleSaveExpense
        );

    }


    if (cancelDelete) {

        cancelDelete.addEventListener(
            "click",
            closeDeleteModal
        );

    }


    if (confirmDelete) {

        confirmDelete.addEventListener(
            "click",
            handleDelete
        );

    }


    /* =================================================
       LIST CLICK
    ================================================= */

    if (expenseList) {

        expenseList.addEventListener(
            "click",
            (event) => {

                const editButton =
                    event.target.closest(
                        ".edit-expense"
                    );


                const deleteButton =
                    event.target.closest(
                        ".delete-expense"
                    );


                if (editButton) {

                    openEditModal(
                        editButton.dataset.id
                    );

                    return;

                }


                if (deleteButton) {

                    openDeleteModal(
                        deleteButton.dataset.id
                    );

                    return;

                }

            }
        );

    }


    /* =================================================
       MODAL OUTSIDE CLICK
    ================================================= */

    if (expenseModal) {

        expenseModal.addEventListener(
            "click",
            (event) => {

                if (
                    event.target === expenseModal
                ) {

                    closeExpenseModal();

                }

            }
        );

    }


    if (deleteModal) {

        deleteModal.addEventListener(
            "click",
            (event) => {

                if (
                    event.target === deleteModal
                ) {

                    closeDeleteModal();

                }

            }
        );

    }


    /* =================================================
       ESC KEY
    ================================================= */

    document.addEventListener(
        "keydown",
        (event) => {

            if (event.key !== "Escape") return;


            if (
                expenseModal.classList.contains("show")
            ) {

                closeExpenseModal();

            } else if (
                deleteModal.classList.contains("show")
            ) {

                closeDeleteModal();

            } else if (
                searchContainer.classList.contains("show")
            ) {

                hideSearch();

            }

        }
    );


    /* =================================================
       INITIALIZE
    ================================================= */

    loadExpenses();

    updateSummary(expenses);

    renderExpenses(expenses);


    /* =================================================
       OPTIONAL GLOBAL ACCESS
       Useful for debugging / other pages
    ================================================= */

    window.JRExpense = {

        getAll: () => [...expenses],

        refresh: refreshPage,

        add: (data) => {

            if (!data) return;

            const item = {

                id:
                    "EXP-" +
                    Date.now(),

                name:
                    data.name || "Expense",

                category:
                    data.category || "Other",

                amount:
                    Number(data.amount) || 0,

                date:
                    data.date || getToday(),

                note:
                    data.note || "",

                createdAt:
                    new Date().toISOString()

            };


            expenses.unshift(item);

            saveExpenses();

            updateSummary(expenses);

            renderExpenses(expenses);

        }

    };

});