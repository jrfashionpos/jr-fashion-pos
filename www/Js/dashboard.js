/* =====================================================
   JR POS - DASHBOARD.JS
   FINAL VERSION
   SALES + DUE + EXPENSE + PURCHASE

   STORAGE:
   ✔ jrSales
   ✔ jrCustomers
   ✔ jrDuePayments
   ✔ jrpos_expenses
   ✔ jrShopSettings
   ✔ purchases

   TODAY:
   ✔ Total Sales
   ✔ Sale Paid
   ✔ New Due
   ✔ Due Collection
   ✔ Cash In
   ✔ Profit
   ✔ Expense
   ✔ Purchase

   MONTH:
   ✔ Total Sales
   ✔ Sale Paid
   ✔ New Due
   ✔ Due Collection
   ✔ Cash In
   ✔ Profit
   ✔ Expense
   ✔ Purchase

   ALL TIME:
   ✔ Total Purchase
===================================================== */

"use strict";


/* =====================================================
   STORAGE KEYS
===================================================== */

const SALES_KEY = "jrSales";
const CUSTOMERS_KEY = "jrCustomers";
const DUE_PAYMENTS_KEY = "jrDuePayments";
const EXPENSE_KEY = "jr_pos_expenses";
const SHOP_SETTINGS_KEY = "jrShopSettings";

/* IMPORTANT:
   Purchase Management uses this exact key
*/
const PURCHASE_KEY = "purchases";


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    function () {

        loadDashboard();
        loadDashboardShopInfo();

    }
);


/* =====================================================
   GET SALES
===================================================== */

function isFullyReturnedDashboardSale(sale) {
    try {
        const records = JSON.parse(localStorage.getItem("jrSalesReturns") || "[]");
        const items = Array.isArray(sale.items) ? sale.items : [];
        if (!items.length) return false;
        return items.every((item, index) => {
            const sold = Number(item.quantity ?? item.qty ?? item.count ?? 0) || 0;
            if (sold <= 0) return true;
            const returned = (Array.isArray(records) ? records : [])
                .filter(r => String(r.saleId) === String(sale.id) && Number(r.itemIndex) === index)
                .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
            return returned >= sold;
        });
    } catch (_) { return false; }
}

function getSales() {

    try {

        const saved =
            localStorage.getItem(SALES_KEY);

        if (!saved) {
            return [];
        }

        const data =
            JSON.parse(saved);

        return Array.isArray(data)
            ? data.filter(sale => !isFullyReturnedDashboardSale(sale))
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
   GET CUSTOMERS
===================================================== */

function getCustomers() {

    try {

        const saved =
            localStorage.getItem(CUSTOMERS_KEY);

        if (!saved) {
            return [];
        }

        const data =
            JSON.parse(saved);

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
   GET DUE PAYMENTS
===================================================== */

function getDuePayments() {

    try {

        const saved =
            localStorage.getItem(DUE_PAYMENTS_KEY);

        if (!saved) {
            return [];
        }

        const data =
            JSON.parse(saved);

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
   GET EXPENSES
===================================================== */

function getExpenses() {

    try {

        const saved =
            localStorage.getItem(EXPENSE_KEY);

        if (!saved) {
            return [];
        }

        const data =
            JSON.parse(saved);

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
   GET PURCHASES
   CONNECTED WITH PURCHASE.JS

   STORAGE:
   purchases
===================================================== */

function getPurchases() {

    try {

        const saved =
            localStorage.getItem(PURCHASE_KEY);

        if (!saved) {
            return [];
        }

        const data =
            JSON.parse(saved);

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
   LOAD DASHBOARD
===================================================== */

function loadDashboard() {

    const sales =
        getSales();

    const duePayments =
        getDuePayments();

    const purchases =
        getPurchases();

    const today =
        new Date();

    const todayString =
        getLocalDateString(today);

    const currentMonth =
        today.getMonth();

    const currentYear =
        today.getFullYear();


    /* =================================================
       TODAY SALES
    ================================================= */

    const todaySales =
        sales.filter(
            sale => {

                return (
                    getSaleDate(
                        sale.saleDate ||
                        sale.date ||
                        sale.createdAt
                    ) === todayString
                );

            }
        );


    /* =================================================
       MONTH SALES
    ================================================= */

    const monthSales =
        sales.filter(
            sale => {

                const date =
                    parseSaleDate(
                        sale.saleDate ||
                        sale.date ||
                        sale.createdAt
                    );

                if (!date) {
                    return false;
                }

                return (
                    date.getMonth() === currentMonth &&
                    date.getFullYear() === currentYear
                );

            }
        );


    /* =================================================
       TODAY CALCULATION
    ================================================= */

    const todayData =
        calculateSales(
            todaySales,
            duePayments,
            todayString
        );


    /* =================================================
       MONTH CALCULATION
    ================================================= */

    const monthData =
        calculateSales(
            monthSales,
            duePayments,
            null,
            currentMonth,
            currentYear
        );


    /* =================================================
       TODAY OVERVIEW
    ================================================= */

    setMoney(
        "todayTotalSales",
        todayData.totalSales
    );

    setMoney(
        "todaySalePaid",
        todayData.salePaid
    );

    setMoney(
        "todayNewDue",
        todayData.newDue
    );

    setMoney(
        "todayDueCollected",
        todayData.dueCollection
    );

    setMoney(
        "todayTotalCash",
        todayData.cashIn
    );

    setMoney(
        "todayProfit",
        todayData.profit
    );

    setMoney(
        "todayExpense",
        getExpenseForDate(todayString)
    );


    /* =================================================
       TODAY PURCHASE
    ================================================= */

    setMoney(
        "todayPurchase",
        getPurchaseForDate(
            purchases,
            todayString
        )
    );


    /* =================================================
       CURRENT DUE
    ================================================= */

    const currentDue =
        calculateCurrentDue(
            sales,
            duePayments
        );

    setMoney(
        "currentDue",
        currentDue
    );


    /* =================================================
       TODAY DATE
    ================================================= */

    setText(
        "todayDate",
        formatTodayDate(today)
    );


    /* =================================================
       MONTH OVERVIEW
    ================================================= */

    setMoney(
        "monthlyTotalSales",
        monthData.totalSales
    );

    setMoney(
        "monthlySalePaid",
        monthData.salePaid
    );

    setMoney(
        "monthlyNewDue",
        monthData.newDue
    );

    setMoney(
        "monthlyDueCollected",
        monthData.dueCollection
    );

    setMoney(
        "monthlyTotalCash",
        monthData.cashIn
    );

    setMoney(
        "monthlyProfit",
        monthData.profit
    );

    setMoney(
        "monthlyExpense",
        getExpenseForMonth(
            currentMonth,
            currentYear
        )
    );


    /* =================================================
       MONTHLY PURCHASE
    ================================================= */

    setMoney(
        "monthlyPurchase",
        getPurchaseForMonth(
            purchases,
            currentMonth,
            currentYear
        )
    );


    /* =================================================
       TOTAL PURCHASE
       ALL TIME
    ================================================= */

    setMoney(
        "totalPurchase",
        getTotalPurchase(
            purchases
        )
    );


    /* =================================================
       MONTH NAME
    ================================================= */

    setText(
        "monthlyName",
        today.toLocaleDateString(
            "en-US",
            {
                month: "long",
                year: "numeric"
            }
        )
    );


    /* =================================================
       RECENT SALES
    ================================================= */

    renderRecentSales(sales);

}


/* =====================================================
   PURCHASE - TODAY
===================================================== */

function getPurchaseForDate(
    purchases,
    dateString
) {

    if (!Array.isArray(purchases)) {
        return 0;
    }

    return purchases.reduce(
        (
            total,
            purchase
        ) => {

            const purchaseDate =
                getPurchaseDate(
                    purchase.date ||
                    purchase.purchaseDate ||
                    purchase.createdAt
                );

            if (
                purchaseDate ===
                dateString
            ) {

                return (
                    total +
                    toNumber(
                        purchase.amount ??
                        purchase.totalAmount ??
                        purchase.total ??
                        0
                    )
                );

            }

            return total;

        },
        0
    );
}


/* =====================================================
   PURCHASE - MONTH
===================================================== */

function getPurchaseForMonth(
    purchases,
    month,
    year
) {

    if (!Array.isArray(purchases)) {
        return 0;
    }

    return purchases.reduce(
        (
            total,
            purchase
        ) => {

            const date =
                parseSaleDate(
                    purchase.date ||
                    purchase.purchaseDate ||
                    purchase.createdAt
                );

            if (!date) {
                return total;
            }

            if (
                date.getMonth() === month &&
                date.getFullYear() === year
            ) {

                return (
                    total +
                    toNumber(
                        purchase.amount ??
                        purchase.totalAmount ??
                        purchase.total ??
                        0
                    )
                );

            }

            return total;

        },
        0
    );
}


/* =====================================================
   PURCHASE - ALL TIME
===================================================== */

function getTotalPurchase(
    purchases
) {

    if (!Array.isArray(purchases)) {
        return 0;
    }

    return purchases.reduce(
        (
            total,
            purchase
        ) => {

            return (
                total +
                toNumber(
                    purchase.amount ??
                    purchase.totalAmount ??
                    purchase.total ??
                    0
                )
            );

        },
        0
    );
}


/* =====================================================
   PURCHASE DATE
===================================================== */

function getPurchaseDate(
    value
) {

    const date =
        parseSaleDate(value);

    if (!date) {
        return "";
    }

    return getLocalDateString(date);
}


/* =====================================================
   NUMBER HELPER
===================================================== */

function toNumber(value) {

    const number =
        Number(value);

    return Number.isFinite(number)
        ? number
        : 0;
}


/* =====================================================
   CALCULATE SALES
===================================================== */

function calculateSales(
    list,
    duePayments,
    todayString = null,
    month = null,
    year = null
) {

    let totalSales = 0;
    let salePaid = 0;
    let newDue = 0;
    let profit = 0;


    list.forEach(
        sale => {

            const grandTotal =
                Number(
                    sale.grandTotal ??
                    sale.totalAmount ??
                    sale.total ??
                    0
                ) || 0;

            const paid =
                Number(
                    sale.paidAmount ??
                    sale.paid ??
                    0
                ) || 0;

            const due =
                Number(
                    sale.dueAmount ??
                    sale.due ??
                    0
                ) || 0;

            totalSales += grandTotal;
            salePaid += paid;
            newDue += due;

            profit +=
                calculateSaleProfit(sale);

        }
    );


    let dueCollection = 0;


    if (todayString) {

        dueCollection =
            getDueCollectionForDate(
                duePayments,
                todayString
            );

    } else if (
        month !== null &&
        year !== null
    ) {

        dueCollection =
            getDueCollectionForMonth(
                duePayments,
                month,
                year
            );
    }


    const cashIn =
        salePaid +
        dueCollection;


    return {

        totalSales,
        salePaid,
        newDue,
        dueCollection,
        cashIn,
        profit

    };

}


/* =====================================================
   SALE PROFIT
===================================================== */

function calculateSaleProfit(
    sale
) {

    if (
        sale &&
        sale.profit !== undefined &&
        sale.profit !== null &&
        sale.profit !== ""
    ) {

        const savedProfit =
            Number(sale.profit);

        if (
            Number.isFinite(savedProfit)
        ) {

            return savedProfit;
        }
    }


    const grandTotal =
        Number(
            sale?.grandTotal ??
            sale?.totalAmount ??
            sale?.total ??
            0
        ) || 0;


    let totalBuyingCost = 0;


    if (
        Array.isArray(sale?.items)
    ) {

        sale.items.forEach(
            item => {

                const buyingPrice =
                    Number(
                        item?.buyingPrice
                    ) || 0;

                const quantity =
                    Number(
                        item?.quantity ??
                        item?.qty ??
                        0
                    ) || 0;

                totalBuyingCost +=
                    buyingPrice *
                    quantity;

            }
        );
    }


    return (
        grandTotal -
        totalBuyingCost
    );

}


/* =====================================================
   DUE COLLECTION - DATE
===================================================== */

function getDueCollectionForDate(
    payments,
    dateString
) {

    if (!Array.isArray(payments)) {
        return 0;
    }

    return payments.reduce(
        (
            total,
            payment
        ) => {

            const paymentDate =
                getSaleDate(
                    payment.date ||
                    payment.paymentDate ||
                    payment.dueDate ||
                    payment.createdAt
                );

            if (
                paymentDate ===
                dateString
            ) {

                return (
                    total +
                    getPaymentAmount(payment)
                );
            }

            return total;

        },
        0
    );
}


/* =====================================================
   DUE COLLECTION - MONTH
===================================================== */

function getDueCollectionForMonth(
    payments,
    month,
    year
) {

    if (!Array.isArray(payments)) {
        return 0;
    }

    return payments.reduce(
        (
            total,
            payment
        ) => {

            const date =
                parseSaleDate(
                    payment.date ||
                    payment.paymentDate ||
                    payment.dueDate ||
                    payment.createdAt
                );

            if (!date) {
                return total;
            }

            if (
                date.getMonth() === month &&
                date.getFullYear() === year
            ) {

                return (
                    total +
                    getPaymentAmount(payment)
                );
            }

            return total;

        },
        0
    );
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

function calculateCurrentDue(sales, duePayments) {
    // ONE canonical total for Dashboard, Customer List and Due List.
    if (window.JRDueCore) {
        return JRDueCore.getTotalCurrentDue(
            JRDueCore.getCustomers(),
            Array.isArray(sales) ? sales : JRDueCore.getSales(),
            Array.isArray(duePayments) ? duePayments : JRDueCore.getCollections()
        );
    }

    // Legacy fallback.
    let newDue = 0;
    (Array.isArray(sales) ? sales : []).forEach(sale => {
        newDue += Number(sale?.dueAmount ?? sale?.due ?? 0) || 0;
    });

    let dueCollection = 0;
    (Array.isArray(duePayments) ? duePayments : []).forEach(payment => {
        dueCollection += Number(payment?.amount ?? payment?.paid ?? 0) || 0;
    });

    return Math.max(0, getTotalOpeningDue() + newDue - dueCollection);
}

/* =====================================================
   OPENING DUE
===================================================== */

function getTotalOpeningDue() {

    const customers =
        getCustomers();

    return customers.reduce(
        (
            total,
            customer
        ) => {

            const openingDue =
                Number(
                    customer.openingDue ??
                    customer.openingBalance ??
                    0
                ) || 0;

            return (
                total +
                openingDue
            );

        },
        0
    );

}


/* =====================================================
   TODAY EXPENSE
===================================================== */

function getExpenseForDate(
    dateString
) {

    return getExpenses()
        .filter(
            expense => {

                return (
                    getSaleDate(
                        expense.date ||
                        expense.expenseDate ||
                        expense.createdAt
                    ) ===
                    dateString
                );

            }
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
   MONTHLY EXPENSE
===================================================== */

function getExpenseForMonth(
    month,
    year
) {

    return getExpenses()
        .filter(
            expense => {

                const date =
                    parseSaleDate(
                        expense.date ||
                        expense.expenseDate ||
                        expense.createdAt
                    );

                if (!date) {
                    return false;
                }

                return (
                    date.getMonth() === month &&
                    date.getFullYear() === year
                );

            }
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
   RECENT SALES
===================================================== */

function renderRecentSales(
    sales
) {

    const container =
        document.getElementById(
            "recentSales"
        );

    if (!container) {
        return;
    }

    container.innerHTML = "";


    const recent =
        [...sales]
            .sort(
                (
                    a,
                    b
                ) => {

                    const dateA =
                        parseSaleDate(
                            a.saleDate ||
                            a.date ||
                            a.createdAt
                        );

                    const dateB =
                        parseSaleDate(
                            b.saleDate ||
                            b.date ||
                            b.createdAt
                        );

                    return (
                        (dateB?.getTime() || 0) -
                        (dateA?.getTime() || 0)
                    );

                }
            )
            .slice(0, 5);


    if (!recent.length) {

        container.innerHTML = `

            <div class="empty-state">

                <span class="material-icons">
                    receipt_long
                </span>

                <p>
                    No sales yet
                </p>

            </div>

        `;

        return;
    }


    recent.forEach(
        sale => {

            const total =
                Number(
                    sale.grandTotal ??
                    sale.totalAmount ??
                    sale.total ??
                    0
                ) || 0;

            const due =
                Number(
                    sale.dueAmount ??
                    sale.due ??
                    0
                ) || 0;

            const status =
                due > 0
                    ? "Due"
                    : "Paid";

            const customerName =
                sale.customer?.name ||
                sale.customer ||
                "Walk-in Customer";

            const invoice =
                sale.invoice ||
                sale.invoiceNo ||
                sale.invoiceNumber ||
                "INV-0000";


            const item =
                document.createElement(
                    "div"
                );

            item.className =
                "recent-sale-item";


            item.innerHTML = `

                <div>

                    <strong>
                        ${escapeHTML(invoice)}
                    </strong>

                    <small>
                        ${escapeHTML(customerName)}
                    </small>

                </div>

                <div style="text-align:right;">

                    <strong>
                        ${formatMoney(total)}
                    </strong>

                    <small
                        class="${
                            due > 0
                                ? "due-status"
                                : "paid-status"
                        }"
                    >
                        ${status}
                    </small>

                </div>

            `;

            container.appendChild(item);

        }
    );

}


/* =====================================================
   DATE PARSER
===================================================== */

function parseSaleDate(
    value
) {

    if (!value) {
        return null;
    }

    const stringValue =
        String(value);


    if (
        /^\d{4}-\d{2}-\d{2}$/.test(
            stringValue
        )
    ) {

        const parts =
            stringValue.split("-");

        return new Date(
            Number(parts[0]),
            Number(parts[1]) - 1,
            Number(parts[2])
        );
    }


    const date =
        new Date(value);

    if (
        isNaN(
            date.getTime()
        )
    ) {

        return null;
    }

    return date;

}


/* =====================================================
   LOCAL DATE STRING
===================================================== */

function getLocalDateString(
    date
) {

    return (
        date.getFullYear() +
        "-" +
        String(
            date.getMonth() + 1
        ).padStart(2, "0") +
        "-" +
        String(
            date.getDate()
        ).padStart(2, "0")
    );

}


/* =====================================================
   GET SALE DATE
===================================================== */

function getSaleDate(
    value
) {

    const date =
        parseSaleDate(value);

    if (!date) {
        return "";
    }

    return getLocalDateString(date);

}


/* =====================================================
   TODAY DATE
===================================================== */

function formatTodayDate(
    date
) {

    return date.toLocaleDateString(
        "en-GB",
        {
            weekday: "long",
            day: "2-digit",
            month: "short",
            year: "numeric"
        }
    );

}


/* =====================================================
   MONEY FORMAT
===================================================== */

function formatMoney(
    amount
) {

    const value =
        Number(amount) || 0;

    return (
        "৳" +
        value.toLocaleString(
            "en-BD",
            {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
            }
        )
    );

}


/* =====================================================
   SET MONEY
===================================================== */

function setMoney(
    id,
    amount
) {

    const element =
        document.getElementById(id);

    if (element) {

        element.textContent =
            formatMoney(amount);

    }

}


/* =====================================================
   SET TEXT
===================================================== */

function setText(
    id,
    value
) {

    const element =
        document.getElementById(id);

    if (element) {

        element.textContent =
            value;

    }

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
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}


/* =====================================================
   SHOP INFORMATION
===================================================== */

function loadDashboardShopInfo() {

    const shopNameElement =
        document.getElementById(
            "dashboardShopName"
        );

    const shopSloganElement =
        document.getElementById(
            "dashboardShopSlogan"
        );

    const shopLogoElement =
        document.getElementById(
            "dashboardShopLogo"
        );


    let settings = {};


    try {

        const savedSettings =
            localStorage.getItem(
                SHOP_SETTINGS_KEY
            );

        if (savedSettings) {

            settings =
                JSON.parse(
                    savedSettings
                );

        }

    } catch (error) {

        console.error(
            "JR POS Shop Settings Error:",
            error
        );

    }


    if (shopNameElement) {

        shopNameElement.textContent =
            settings.shopName ||
            "JR POS";

    }


    if (shopSloganElement) {

        shopSloganElement.textContent =
            settings.shopSlogan ||
            "Shop Dashboard";

    }


    if (
        shopLogoElement &&
        settings.shopLogo
    ) {

        shopLogoElement.src =
            settings.shopLogo;

    }

}


/* =====================================================
   PAGE SHOW
===================================================== */

window.addEventListener(
    "pageshow",
    function () {

        loadDashboard();
        loadDashboardShopInfo();

    }
);


/* =====================================================
   STORAGE CHANGE
===================================================== */

window.addEventListener(
    "storage",
    function (event) {

        loadDashboard();

        if (
            event.key ===
            SHOP_SETTINGS_KEY
        ) {

            loadDashboardShopInfo();

        }

    }
);


/* =====================================================
   END
===================================================== */