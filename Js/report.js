/* =====================================================
   JR POS
   COMPLETE REPORT JAVASCRIPT
   FINAL + PURCHASE MANAGEMENT

   REPORTS:
   Summary
   Sales
   Purchase
   Due
   Profit
   Expense
   Customer
   Cash / Collection

   PERIOD:
   Today
   This Month
   This Year
   All Time
   Custom Date

   STORAGE:
   ✔ jrSales
   ✔ purchases
   ✔ jrpos_expenses
   ✔ jrCustomers
   ✔ jrDuePayments

   NOTE:
   Purchase is NOT deducted from Profit.
   Expense is NOT deducted from Profit.
===================================================== */

"use strict";


/* =====================================================
   STORAGE
===================================================== */

const SALES_KEY =
    "jrSales";

const PURCHASE_KEY =
    "purchases";

const EXPENSE_KEY =
    "jr_pos_expenses";

const CUSTOMER_KEY =
    "jrCustomers";

const DUE_PAYMENTS_KEY =
    "jrDuePayments";


/* =====================================================
   STATE
===================================================== */

let currentReport =
    "summary";

let currentPeriod =
    "today";

let customFrom =
    "";

let customTo =
    "";


/* =====================================================
   INIT
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {

        setupEvents();

        loadReport();

    }
);


/* =====================================================
   STORAGE HELPERS
===================================================== */

function getSales() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    SALES_KEY
                ) || "[]"
            );

        return Array.isArray(data)
            ? data
            : [];

    } catch (error) {

        console.error(
            "JR POS Sales Error:",
            error
        );

        return [];

    }

}


/* =====================================================
   PURCHASES
===================================================== */

function getPurchases() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    PURCHASE_KEY
                ) || "[]"
            );

        return Array.isArray(data)
            ? data
            : [];

    } catch (error) {

        console.error(
            "JR POS Purchase Error:",
            error
        );

        return [];

    }

}


/* =====================================================
   EXPENSES
===================================================== */

function getExpenses() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    EXPENSE_KEY
                ) || "[]"
            );

        return Array.isArray(data)
            ? data
            : [];

    } catch (error) {

        console.error(
            "JR POS Expense Error:",
            error
        );

        return [];

    }

}


/* =====================================================
   CUSTOMERS
===================================================== */

function getCustomers() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    CUSTOMER_KEY
                ) || "[]"
            );

        return Array.isArray(data)
            ? data
            : [];

    } catch (error) {

        console.error(
            "JR POS Customer Error:",
            error
        );

        return [];

    }

}


/* =====================================================
   DUE PAYMENTS
===================================================== */

function getDuePayments() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    DUE_PAYMENTS_KEY
                ) || "[]"
            );

        return Array.isArray(data)
            ? data
            : [];

    } catch (error) {

        console.error(
            "JR POS Due Payment Error:",
            error
        );

        return [];

    }

}


/* =====================================================
   EVENTS
===================================================== */

function setupEvents() {


    /* =================================================
       REPORT TYPE
    ================================================= */

    document
        .querySelectorAll(
            ".report-type"
        )
        .forEach(
            button => {

                button.addEventListener(
                    "click",
                    () => {

                        document
                            .querySelectorAll(
                                ".report-type"
                            )
                            .forEach(
                                item =>
                                    item.classList.remove(
                                        "active"
                                    )
                            );


                        button.classList.add(
                            "active"
                        );


                        currentReport =
                            button.dataset.report;


                        loadReport();

                    }
                );

            }
        );


    /* =================================================
       PERIOD
    ================================================= */

    document
        .querySelectorAll(
            ".period-btn"
        )
        .forEach(
            button => {

                button.addEventListener(
                    "click",
                    () => {

                        document
                            .querySelectorAll(
                                ".period-btn"
                            )
                            .forEach(
                                item =>
                                    item.classList.remove(
                                        "active"
                                    )
                            );


                        button.classList.add(
                            "active"
                        );


                        currentPeriod =
                            button.dataset.period;


                        loadReport();

                    }
                );

            }
        );


    /* =================================================
       CUSTOM DATE
    ================================================= */

    const applyDate =
        document.getElementById(
            "applyDate"
        );


    if (applyDate) {

        applyDate.addEventListener(
            "click",
            () => {

                const from =
                    document.getElementById(
                        "fromDate"
                    )?.value;


                const to =
                    document.getElementById(
                        "toDate"
                    )?.value;


                if (!from || !to) {

                    alert(
                        "Please select From and To date."
                    );

                    return;

                }


                if (from > to) {

                    alert(
                        "From date cannot be after To date."
                    );

                    return;

                }


                customFrom =
                    from;

                customTo =
                    to;

                currentPeriod =
                    "custom";


                document
                    .querySelectorAll(
                        ".period-btn"
                    )
                    .forEach(
                        item =>
                            item.classList.remove(
                                "active"
                            )
                    );


                loadReport();

            }
        );

    }


    /* =================================================
       REFRESH
    ================================================= */

    const refresh =
        document.getElementById(
            "refreshReport"
        );


    if (refresh) {

        refresh.addEventListener(
            "click",
            loadReport
        );

    }

}


/* =====================================================
   LOAD REPORT
===================================================== */

function loadReport() {

    let data;


    switch (currentReport) {

        case "sales":

            data =
                getSalesReport();

            break;


        case "purchase":

            data =
                getPurchaseReport();

            break;


        case "due":

            data =
                getDueReport();

            break;


        case "profit":

            data =
                getProfitReport();

            break;


        case "expense":

            data =
                getExpenseReport();

            break;


        case "customer":

            data =
                getCustomerReport();

            break;


        case "cash":

            data =
                getCashReport();

            break;


        default:

            data =
                getSummaryReport();

    }


    renderReport(
        data
    );

}


/* =====================================================
   FILTER DATE
===================================================== */

function isInPeriod(
    value
) {

    const date =
        parseDate(value);


    if (!date) {

        return false;

    }


    const now =
        new Date();


    if (
        currentPeriod ===
        "today"
    ) {

        return (
            getDateString(date) ===
            getDateString(now)
        );

    }


    if (
        currentPeriod ===
        "month"
    ) {

        return (
            date.getMonth() ===
                now.getMonth()
            &&
            date.getFullYear() ===
                now.getFullYear()
        );

    }


    if (
        currentPeriod ===
        "year"
    ) {

        return (
            date.getFullYear() ===
            now.getFullYear()
        );

    }


    if (
        currentPeriod ===
        "custom"
    ) {

        const dateString =
            getDateString(date);


        return (
            dateString >= customFrom &&
            dateString <= customTo
        );

    }


    return true;

}


/* =====================================================
   FILTERED SALES
===================================================== */

function getFilteredSales() {

    return getSales()
        .filter(
            sale =>
                isInPeriod(
                    sale.saleDate ||
                    sale.date ||
                    sale.createdAt
                )
        );

}


/* =====================================================
   FILTERED PURCHASES
===================================================== */

function getFilteredPurchases() {

    return getPurchases()
        .filter(
            purchase =>
                isInPeriod(
                    purchase.date ||
                    purchase.purchaseDate ||
                    purchase.createdAt
                )
        );

}


/* =====================================================
   SALES REPORT
===================================================== */

function getSalesReport() {

    const sales =
        getFilteredSales();


    let totalSales = 0;

    let paid = 0;

    let due = 0;

    let profit = 0;


    sales.forEach(
        sale => {

            totalSales +=
                getSaleTotal(
                    sale
                );


            paid +=
                getSalePaid(
                    sale
                );


            due +=
                getSaleDue(
                    sale
                );


            profit +=
                getSaleProfit(
                    sale
                );

        }
    );


    return {

        title:
            "Sales Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Total Sales",
                money(totalSales)
            ],

            [
                "Sale Paid",
                money(paid)
            ],

            [
                "New Due",
                money(due)
            ],

            [
                "Profit",
                money(profit)
            ]

        ],

        rows:
            sales

    };

}


/* =====================================================
   PURCHASE REPORT
===================================================== */

function getPurchaseReport() {

    const purchases =
        getFilteredPurchases();


    let totalPurchase = 0;

    let totalPaid = 0;

    let totalDue = 0;


    purchases.forEach(
        purchase => {

            const amount =
                getPurchaseTotal(
                    purchase
                );


            const paid =
                getPurchasePaid(
                    purchase
                );


            const due =
                getPurchaseDue(
                    purchase
                );


            totalPurchase +=
                amount;


            totalPaid +=
                paid;


            totalDue +=
                due;

        }
    );


    return {

        title:
            "Purchase Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Total Purchase",
                money(totalPurchase)
            ],

            [
                "Purchase Paid",
                money(totalPaid)
            ],

            [
                "Purchase Due",
                money(totalDue)
            ],

            [
                "Records",
                purchases.length
            ]

        ],

        rows:
            purchases

    };

}


/* =====================================================
   DUE REPORT
===================================================== */

function getDueReport() {

    const sales =
        getFilteredSales();


    let newDue = 0;


    sales.forEach(
        sale => {

            newDue +=
                getSaleDue(
                    sale
                );

        }
    );


    const collection =
        getFilteredDueCollection();


    const currentDue =
        calculateCurrentDue();


    return {

        title:
            "Due Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "New Due",
                money(newDue)
            ],

            [
                "Due Collection",
                money(collection)
            ],

            [
                "Current Due",
                money(currentDue)
            ]

        ],

        rows:
            sales.filter(
                sale =>
                    getSaleDue(
                        sale
                    ) > 0
            )

    };

}


/* =====================================================
   PROFIT REPORT
===================================================== */

function getProfitReport() {

    const sales =
        getFilteredSales();


    let salesAmount = 0;

    let buyingCost = 0;

    let profit = 0;


    sales.forEach(
        sale => {

            salesAmount +=
                getSaleTotal(
                    sale
                );


            buyingCost +=
                getBuyingCost(
                    sale
                );


            profit +=
                getSaleProfit(
                    sale
                );

        }
    );


    return {

        title:
            "Profit Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Sales",
                money(salesAmount)
            ],

            [
                "Buying Cost",
                money(buyingCost)
            ],

            [
                "Gross Profit",
                money(profit)
            ],

            [
                "Expense",
                money(
                    getFilteredExpenseTotal()
                )
            ]

        ],

        rows:
            sales

    };

}


/* =====================================================
   EXPENSE REPORT
===================================================== */

function getExpenseReport() {

    const expenses =
        getExpenses()
            .filter(
                expense =>
                    isInPeriod(
                        expense.date ||
                        expense.expenseDate ||
                        expense.createdAt
                    )
            );


    let total = 0;


    expenses.forEach(
        expense => {

            total +=
                Number(
                    expense.amount
                ) || 0;

        }
    );


    return {

        title:
            "Expense Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Total Expense",
                money(total)
            ],

            [
                "Records",
                expenses.length
            ],

            [
                "Average",
                money(
                    expenses.length
                        ? total / expenses.length
                        : 0
                )
            ]

        ],

        rows:
            expenses

    };

}


/* =====================================================
   CUSTOMER REPORT
===================================================== */

function getCustomerReport() {

    const customers =
        getCustomers();


    let totalDue = 0;


    customers.forEach(
        customer => {

            totalDue +=
                getCustomerDue(
                    customer
                );

        }
    );


    return {

        title:
            "Customer Report",

        subtitle:
            "Customer and due overview",

        stats: [

            [
                "Total Customers",
                customers.length
            ],

            [
                "Customers With Due",
                customers.filter(
                    customer =>
                        getCustomerDue(
                            customer
                        ) > 0
                ).length
            ],

            [
                "Total Customer Due",
                money(totalDue)
            ]

        ],

        rows:
            customers

    };

}


/* =====================================================
   CASH REPORT
===================================================== */

function getCashReport() {

    const sales =
        getFilteredSales();


    let salePaid = 0;


    sales.forEach(
        sale => {

            salePaid +=
                getSalePaid(
                    sale
                );

        }
    );


    const collection =
        getFilteredDueCollection();


    return {

        title:
            "Cash / Collection Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Sale Paid",
                money(salePaid)
            ],

            [
                "Due Collection",
                money(collection)
            ],

            [
                "Total Cash In",
                money(
                    salePaid +
                    collection
                )
            ]

        ],

        rows:
            sales

    };

}


/* =====================================================
   SUMMARY REPORT
===================================================== */

function getSummaryReport() {

    const sales =
        getFilteredSales();


    const purchases =
        getFilteredPurchases();


    const expenses =
        getExpenses()
            .filter(
                expense =>
                    isInPeriod(
                        expense.date ||
                        expense.expenseDate ||
                        expense.createdAt
                    )
            );


    let totalSales = 0;

    let salePaid = 0;

    let newDue = 0;

    let profit = 0;

    let expense = 0;

    let totalPurchase = 0;

    let purchasePaid = 0;

    let purchaseDue = 0;


    /* =================================================
       SALES
    ================================================= */

    sales.forEach(
        sale => {

            totalSales +=
                getSaleTotal(
                    sale
                );


            salePaid +=
                getSalePaid(
                    sale
                );


            newDue +=
                getSaleDue(
                    sale
                );


            profit +=
                getSaleProfit(
                    sale
                );

        }
    );


    /* =================================================
       PURCHASE
    ================================================= */

    purchases.forEach(
        purchase => {

            totalPurchase +=
                getPurchaseTotal(
                    purchase
                );


            purchasePaid +=
                getPurchasePaid(
                    purchase
                );


            purchaseDue +=
                getPurchaseDue(
                    purchase
                );

        }
    );


    /* =================================================
       EXPENSE
    ================================================= */

    expenses.forEach(
        item => {

            expense +=
                Number(
                    item.amount
                ) || 0;

        }
    );


    const collection =
        getFilteredDueCollection();


    return {

        title:
            "Summary Report",

        subtitle:
            getPeriodText(),

        stats: [

            [
                "Total Sales",
                money(totalSales)
            ],

            [
                "Sale Paid",
                money(salePaid)
            ],

            [
                "New Due",
                money(newDue)
            ],

            [
                "Due Collection",
                money(collection)
            ],

            [
                "Cash In",
                money(
                    salePaid +
                    collection
                )
            ],

            [
                "Total Purchase",
                money(totalPurchase)
            ],

            [
                "Purchase Paid",
                money(purchasePaid)
            ],

            [
                "Purchase Due",
                money(purchaseDue)
            ],

            [
                "Profit",
                money(profit)
            ],

            [
                "Expense",
                money(expense)
            ],

            [
                "Current Due",
                money(
                    calculateCurrentDue()
                )
            ]

        ],

        rows:
            sales

    };

}


/* =====================================================
   FILTERED DUE COLLECTION
===================================================== */

function getFilteredDueCollection() {

    const payments =
        getDuePayments();


    let total = 0;


    payments.forEach(
        payment => {

            const date =
                payment.date ||
                payment.paymentDate ||
                payment.dueDate ||
                payment.createdAt;


            if (
                isInPeriod(
                    date
                )
            ) {

                total +=
                    getPaymentAmount(
                        payment
                    );

            }

        }
    );


    /*
       FALLBACK:
       If jrDuePayments is empty, use
       collection stored inside sales.
    */

    if (
        payments.length === 0
    ) {

        const sales =
            getFilteredSales();


        sales.forEach(
            sale => {

                total +=
                    getDueCollection(
                        sale
                    );

            }
        );

    }


    return total;

}


/* =====================================================
   PAYMENT AMOUNT
===================================================== */

function getPaymentAmount(
    payment
) {

    return Number(
        payment.amount ??
        payment.paidAmount ??
        payment.paymentAmount ??
        payment.value ??
        0
    ) || 0;

}


/* =====================================================
   CURRENT DUE
===================================================== */

function calculateCurrentDue() {
    // Reports use exactly the same canonical ledger as Dashboard,
    // Customer List and Due List.
    if (window.JRDueCore) {
        return JRDueCore.getTotalCurrentDue(
            JRDueCore.getCustomers(),
            JRDueCore.getSales(),
            JRDueCore.getCollections()
        );
    }
    return 0;
}


/* =====================================================
   PURCHASE HELPERS
===================================================== */

function getPurchaseTotal(
    purchase
) {

    return Number(
        purchase.amount ??
        purchase.totalAmount ??
        purchase.total ??
        0
    ) || 0;

}


function getPurchasePaid(
    purchase
) {

    return Number(
        purchase.paidAmount ??
        purchase.paid ??
        0
    ) || 0;

}


function getPurchaseDue(
    purchase
) {

    const savedDue =
        purchase.dueAmount;


    if (
        savedDue !== undefined &&
        savedDue !== null
    ) {

        return Math.max(
            Number(
                savedDue
            ) || 0,
            0
        );

    }


    return Math.max(
        getPurchaseTotal(
            purchase
        ) -
        getPurchasePaid(
            purchase
        ),
        0
    );

}


/* =====================================================
   SALE HELPERS
===================================================== */

function getSaleTotal(
    sale
) {

    return Number(
        sale.grandTotal ??
        sale.totalAmount ??
        sale.total ??
        0
    ) || 0;

}


function getSalePaid(
    sale
) {

    return Number(
        sale.paidAmount ??
        sale.paid ??
        0
    ) || 0;

}


function getSaleDue(
    sale
) {

    return Number(
        sale.dueAmount ??
        sale.due ??
        0
    ) || 0;

}


/* =====================================================
   PROFIT
===================================================== */

function getSaleProfit(
    sale
) {

    if (
        sale.profit !== undefined &&
        sale.profit !== null &&
        sale.profit !== ""
    ) {

        const saved =
            Number(
                sale.profit
            );


        if (
            Number.isFinite(
                saved
            )
        ) {

            return saved;

        }

    }


    const total =
        getSaleTotal(
            sale
        );


    return (
        total -
        getBuyingCost(
            sale
        )
    );

}


function getBuyingCost(
    sale
) {

    let total = 0;


    if (
        Array.isArray(
            sale.items
        )
    ) {

        sale.items.forEach(
            item => {

                const buying =
                    Number(
                        item.buyingPrice
                    ) || 0;


                const qty =
                    Number(
                        item.quantity ??
                        item.qty ??
                        0
                    ) || 0;


                total +=
                    buying *
                    qty;

            }
        );

    }


    return total;

}


/* =====================================================
   OLD SALE DUE COLLECTION
===================================================== */

function getDueCollection(
    sale
) {

    if (
        Array.isArray(
            sale.dueCollections
        )
    ) {

        return sale.dueCollections.reduce(
            (
                total,
                payment
            ) => {

                return (
                    total +
                    (
                        Number(
                            payment.amount
                        ) || 0
                    )
                );

            },
            0
        );

    }


    if (
        sale.dueCollected !==
        undefined
    ) {

        return Number(
            sale.dueCollected
        ) || 0;

    }


    if (
        sale.collection !==
        undefined
    ) {

        return Number(
            sale.collection
        ) || 0;

    }


    return 0;

}


/* =====================================================
   CUSTOMER
===================================================== */

function getCustomerDue(
    customer
) {

    // Reports use the same canonical due calculation.
    if (window.JRDueCore) {
        return JRDueCore.calculateCustomerDue(
            customer,
            JRDueCore.getSales(),
            JRDueCore.getCollections()
        );
    }

    return Number(
        customer.currentDue ??
        customer.totalDue ??
        customer.due ??
        0
    ) || 0;

}


function getCustomerName(
    sale
) {

    if (
        sale.customer &&
        typeof sale.customer ===
            "object"
    ) {

        return (
            sale.customer.name ||
            "Walk-in Customer"
        );

    }


    return (
        sale.customer ||
        sale.customerName ||
        "Walk-in Customer"
    );

}


/* =====================================================
   EXPENSE TOTAL
===================================================== */

function getFilteredExpenseTotal() {

    return getExpenses()
        .filter(
            expense =>
                isInPeriod(
                    expense.date ||
                    expense.expenseDate ||
                    expense.createdAt
                )
        )
        .reduce(
            (
                total,
                expense
            ) => {

                return (
                    total +
                    (
                        Number(
                            expense.amount
                        ) || 0
                    )
                );

            },
            0
        );

}


/* =====================================================
   RENDER REPORT
===================================================== */

function renderReport(
    data
) {

    const content =
        document.getElementById(
            "reportContent"
        );


    const empty =
        document.getElementById(
            "emptyReport"
        );


    const title =
        document.getElementById(
            "reportTitle"
        );


    const subtitle =
        document.getElementById(
            "reportSubtitle"
        );


    if (title) {

        title.textContent =
            data.title;

    }


    if (subtitle) {

        subtitle.textContent =
            data.subtitle;

    }


    if (!content) {

        return;

    }


    content.innerHTML =
        renderStats(
            data.stats
        );


    if (
        !data.rows.length &&
        currentReport !== "summary"
    ) {

        if (empty) {

            empty.style.display =
                "block";

        }

        return;

    }


    if (empty) {

        empty.style.display =
            "none";

    }


    /* =================================================
       CUSTOMER
    ================================================= */

    if (
        currentReport ===
        "customer"
    ) {

        content.innerHTML +=
            renderCustomers(
                data.rows
            );

        return;

    }


    /* =================================================
       EXPENSE
    ================================================= */

    if (
        currentReport ===
        "expense"
    ) {

        content.innerHTML +=
            renderExpenses(
                data.rows
            );

        return;

    }


    /* =================================================
       PURCHASE
    ================================================= */

    if (
        currentReport ===
        "purchase"
    ) {

        content.innerHTML +=
            renderPurchaseTable(
                data.rows
            );

        return;

    }


    /* =================================================
       SALES / OTHER
    ================================================= */

    content.innerHTML +=
        renderSalesTable(
            data.rows
        );

}


/* =====================================================
   STATS
===================================================== */

function renderStats(
    stats
) {

    if (
        !stats ||
        !stats.length
    ) {

        return "";

    }


    return `

        <div class="stat-grid">

            ${stats.map(
                item => `

                    <div class="stat-card">

                        <span>
                            ${escapeHTML(
                                item[0]
                            )}
                        </span>

                        <strong>
                            ${escapeHTML(
                                item[1]
                            )}
                        </strong>

                    </div>

                `
            ).join("")}

        </div>

    `;

}


/* =====================================================
   PURCHASE TABLE
===================================================== */

function renderPurchaseTable(
    rows
) {

    if (!rows.length) {

        return "";

    }


    return `

        <div class="table-card">

            <div class="table-scroll">

                <table class="report-table">

                    <thead>

                        <tr>

                            <th>
                                Supplier
                            </th>

                            <th>
                                Date
                            </th>

                            <th>
                                Products
                            </th>

                            <th>
                                Total
                            </th>

                            <th>
                                Paid
                            </th>

                            <th>
                                Due
                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        ${rows.map(
                            purchase => {

                                const products =
                                    Array.isArray(
                                        purchase.products
                                    )
                                        ? purchase.products
                                        : [];


                                const productNames =
                                    products
                                        .map(
                                            product =>
                                                product.name || ""
                                        )
                                        .filter(Boolean)
                                        .join(", ");


                                const due =
                                    getPurchaseDue(
                                        purchase
                                    );


                                return `

                                    <tr>

                                        <td>

                                            <strong>
                                                ${escapeHTML(
                                                    purchase.supplier ||
                                                    "Unknown Supplier"
                                                )}
                                            </strong>

                                        </td>


                                        <td>
                                            ${formatDate(
                                                purchase.date ||
                                                purchase.purchaseDate ||
                                                purchase.createdAt
                                            )}
                                        </td>


                                        <td>
                                            ${escapeHTML(
                                                productNames ||
                                                "-"
                                            )}
                                        </td>


                                        <td class="amount">
                                            ${money(
                                                getPurchaseTotal(
                                                    purchase
                                                )
                                            )}
                                        </td>


                                        <td class="amount">
                                            ${money(
                                                getPurchasePaid(
                                                    purchase
                                                )
                                            )}
                                        </td>


                                        <td class="amount">

                                            <span
                                                class="${
                                                    due > 0
                                                        ? "status status-due"
                                                        : "status status-paid"
                                                }">

                                                ${money(
                                                    due
                                                )}

                                            </span>

                                        </td>

                                    </tr>

                                `;

                            }
                        ).join("")}

                    </tbody>

                </table>

            </div>

        </div>

    `;

}


/* =====================================================
   SALES TABLE
===================================================== */

function renderSalesTable(
    rows
) {

    if (!rows.length) {

        return "";

    }


    return `

        <div class="table-card">

            <div class="table-scroll">

                <table class="report-table">

                    <thead>

                        <tr>

                            <th>
                                Invoice
                            </th>

                            <th>
                                Date
                            </th>

                            <th>
                                Customer
                            </th>

                            <th>
                                Status
                            </th>

                            <th>
                                Sale
                            </th>

                            <th>
                                Paid
                            </th>

                            <th>
                                Due
                            </th>

                            <th>
                                Profit
                            </th>

                        </tr>

                    </thead>

                    <tbody>

                        ${rows.map(
                            sale => {

                                const due =
                                    getSaleDue(
                                        sale
                                    );


                                return `

                                    <tr>

                                        <td>

                                            <strong>
                                                ${escapeHTML(
                                                    sale.invoice ||
                                                    sale.invoiceNo ||
                                                    "INV-0000"
                                                )}
                                            </strong>

                                        </td>

                                        <td>
                                            ${formatDate(
                                                sale.saleDate ||
                                                sale.date ||
                                                sale.createdAt
                                            )}
                                        </td>

                                        <td>
                                            ${escapeHTML(
                                                getCustomerName(
                                                    sale
                                                )
                                            )}
                                        </td>

                                        <td>

                                            <span
                                                class="status ${
                                                    due > 0
                                                        ? "status-due"
                                                        : "status-paid"
                                                }">

                                                ${
                                                    due > 0
                                                        ? "Due"
                                                        : "Paid"
                                                }

                                            </span>

                                        </td>

                                        <td class="amount">
                                            ${money(
                                                getSaleTotal(
                                                    sale
                                                )
                                            )}
                                        </td>

                                        <td class="amount">
                                            ${money(
                                                getSalePaid(
                                                    sale
                                                )
                                            )}
                                        </td>

                                        <td class="amount">
                                            ${money(
                                                due
                                            )}
                                        </td>

                                        <td class="amount">
                                            ${money(
                                                getSaleProfit(
                                                    sale
                                                )
                                            )}
                                        </td>

                                    </tr>

                                `;

                            }
                        ).join("")}

                    </tbody>

                </table>

            </div>

        </div>

    `;

}


/* =====================================================
   EXPENSE TABLE
===================================================== */

function renderExpenses(
    rows
) {

    return `

        <div class="table-card">

            <div class="table-scroll">

                <table class="report-table">

                    <thead>

                        <tr>

                            <th>
                                Date
                            </th>

                            <th>
                                Category
                            </th>

                            <th>
                                Title
                            </th>

                            <th>
                                Note
                            </th>

                            <th>
                                Amount
                            </th>

                        </tr>

                    </thead>

                    <tbody>

                        ${rows.map(
                            expense => `

                                <tr>

                                    <td>
                                        ${formatDate(
                                            expense.date ||
                                            expense.expenseDate ||
                                            expense.createdAt
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            expense.category ||
                                            "Other"
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            expense.name ||
                                            expense.title ||
                                            "Expense"
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            expense.note ||
                                            "-"
                                        )}
                                    </td>

                                    <td class="amount">
                                        ${money(
                                            expense.amount
                                        )}
                                    </td>

                                </tr>

                            `
                        ).join("")}

                    </tbody>

                </table>

            </div>

        </div>

    `;

}


/* =====================================================
   CUSTOMER REPORT
===================================================== */

function renderCustomers(
    rows
) {

    if (!rows.length) {

        return "";

    }


    return rows.map(
        customer => {

            const name =
                customer.name ||
                customer.customerName ||
                "Customer";


            const phone =
                customer.phone ||
                customer.mobile ||
                "";


            const due =
                getCustomerDue(
                    customer
                );


            return `

                <div class="customer-report-card">

                    <div class="customer-info">

                        <h3>
                            ${escapeHTML(
                                name
                            )}
                        </h3>

                        <p>
                            ${escapeHTML(
                                phone
                            )}
                        </p>

                    </div>


                    <div class="customer-amount">

                        <strong>
                            ${money(
                                due
                            )}
                        </strong>

                        <small>
                            Current Due
                        </small>

                    </div>

                </div>

            `;

        }
    ).join("");

}


/* =====================================================
   PERIOD TEXT
===================================================== */

function getPeriodText() {

    if (
        currentPeriod ===
        "today"
    ) {

        return "Today's report";

    }


    if (
        currentPeriod ===
        "month"
    ) {

        return "This month's report";

    }


    if (
        currentPeriod ===
        "year"
    ) {

        return "This year's report";

    }


    if (
        currentPeriod ===
        "custom"
    ) {

        return (
            "From " +
            formatDate(
                customFrom
            ) +
            " to " +
            formatDate(
                customTo
            )
        );

    }


    return "All time report";

}


/* =====================================================
   DATE
===================================================== */

function parseDate(
    value
) {

    if (!value) {

        return null;

    }


    const stringValue =
        String(
            value
        );


    if (
        /^\d{4}-\d{2}-\d{2}$/.test(
            stringValue
        )
    ) {

        const parts =
            stringValue.split(
                "-"
            );


        return new Date(
            Number(parts[0]),
            Number(parts[1]) - 1,
            Number(parts[2])
        );

    }


    const date =
        new Date(
            value
        );


    if (
        isNaN(
            date.getTime()
        )
    ) {

        return null;

    }


    return date;

}


function getDateString(
    date
) {

    return (
        date.getFullYear() +
        "-" +
        String(
            date.getMonth() + 1
        ).padStart(
            2,
            "0"
        ) +
        "-" +
        String(
            date.getDate()
        ).padStart(
            2,
            "0"
        )
    );

}


/* =====================================================
   FORMAT DATE
===================================================== */

function formatDate(
    value
) {

    const date =
        parseDate(
            value
        );


    if (!date) {

        return "-";

    }


    return date.toLocaleDateString(
        "en-GB",
        {
            day: "2-digit",
            month: "short",
            year: "numeric"
        }
    );

}


/* =====================================================
   MONEY
===================================================== */

function money(
    value
) {

    const amount =
        Number(
            value
        ) || 0;


    return (
        "৳" +
        amount.toLocaleString(
            "en-BD",
            {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
            }
        )
    );

}


/* =====================================================
   ESCAPE HTML
===================================================== */

function escapeHTML(
    value
) {

    return String(
        value ?? ""
    )
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );

}


/* =====================================================
   AUTO REFRESH
===================================================== */

window.addEventListener(
    "pageshow",
    () => {

        loadReport();

    }
);


window.addEventListener(
    "storage",
    () => {

        loadReport();

    }
);


/* =====================================================
   END
===================================================== */

