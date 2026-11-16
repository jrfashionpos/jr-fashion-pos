/* =====================================================
   JR FASHION POS
   DUE MANAGEMENT
   due.js
   CLEAN FINAL VERSION

   =====================================================
   STORAGE
   =====================================================

   CUSTOMERS:
   jrCustomers

   SALES:
   jrSales

   DUE COLLECTION:
   jrDuePayments

   IMPORTANT:
   jrDueCollections is NOT USED.
   Old collection data will never affect the total.

   =====================================================

   FINAL DUE FORMULA:

   Current Due
   =
   Opening Due
   + Due Sale Outstanding
   - Due Collection

===================================================== */

"use strict";


/* =====================================================
   STORAGE KEYS
===================================================== */

const SALES_KEY = "jrSales";
const CUSTOMER_KEY = "jrCustomers";
const COLLECTION_KEY = "jrDuePayments";


/* =====================================================
   GLOBAL
===================================================== */

let dueCustomers = [];
let selectedCustomer = null;


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {

        setupEvents();

        setupDueDateFilter();

        loadDueData();

    }
);


/* =====================================================
   EVENTS
===================================================== */

function setupEvents() {

    document
        .getElementById("backButton")
        ?.addEventListener(
            "click",
            goBack
        );


    document
        .getElementById("searchButton")
        ?.addEventListener(
            "click",
            openSearch
        );


    document
        .getElementById("closeSearch")
        ?.addEventListener(
            "click",
            closeSearchBox
        );


    document
        .getElementById("searchInput")
        ?.addEventListener(
            "input",
            filterDueCustomers
        );


    document
        .getElementById("modalClose")
        ?.addEventListener(
            "click",
            closeDueModal
        );


    document
        .getElementById("closeDueButton")
        ?.addEventListener(
            "click",
            closeDueModal
        );


    document
        .getElementById("collectButton")
        ?.addEventListener(
            "click",
            collectDue
        );


    document
        .getElementById("newSaleButton")
        ?.addEventListener(
            "click",
            newSaleFromDue
        );


    document.addEventListener(
        "keydown",
        event => {

            if (
                event.key === "Escape"
            ) {

                closeDueModal();

            }

        }
    );

}


/* =====================================================
   LOAD ALL DUE DATA
===================================================== */

function loadDueData() {
    // ONE canonical ledger for Due List.
    if (window.JRDueCore) {
        const snapshot = JRDueCore.getCanonicalSnapshot(
            getCustomers(),
            getSales(),
            getCollections()
        );
        dueCustomers = snapshot.buckets.filter(b => b.currentDue > 0);
        // Newest activity first. A customer who just paid/collected due
        // comes to the top; otherwise the latest due sale/activity is used.
        dueCustomers.sort(compareDueCustomersByLatestActivity);
    } else {
        dueCustomers = [];
    }

    renderSummary();
    renderDueList();
}


/* =====================================================
   DUE LIST ORDER
   Latest due collection/activity first.
===================================================== */

function dateTimeValue(value) {
    const t = new Date(value || 0).getTime();
    return Number.isFinite(t) ? t : 0;
}

function getLatestCollectionTime(customer) {
    if (!Array.isArray(customer?.collections) || !customer.collections.length) return 0;
    return Math.max(
        ...customer.collections.map(payment =>
            dateTimeValue(
                payment?.createdAt ||
                payment?.paymentDate ||
                payment?.date
            )
        )
    );
}

function getLatestDueActivityTime(customer) {
    const times = [];

    if (Array.isArray(customer?.sales)) {
        customer.sales.forEach(sale => {
            times.push(
                dateTimeValue(
                    sale?.createdAt ||
                    sale?.saleDate ||
                    sale?.date
                )
            );
        });
    }

    if (Array.isArray(customer?.collections)) {
        customer.collections.forEach(payment => {
            times.push(
                dateTimeValue(
                    payment?.createdAt ||
                    payment?.paymentDate ||
                    payment?.date
                )
            );
        });
    }

    return times.length ? Math.max(...times) : 0;
}

function compareDueCustomersByLatestActivity(a, b) {
    const collectionA = getLatestCollectionTime(a);
    const collectionB = getLatestCollectionTime(b);

    // Any recent collection has priority over customers without a collection.
    if (collectionA !== collectionB) {
        return collectionB - collectionA;
    }

    const activityA = getLatestDueActivityTime(a);
    const activityB = getLatestDueActivityTime(b);

    if (activityA !== activityB) {
        return activityB - activityA;
    }

    return String(a?.name || "").localeCompare(
        String(b?.name || ""),
        undefined,
        { sensitivity: "base" }
    );
}

function formatDueDate(value) {
    const t = dateTimeValue(value);
    if (!t) return "";
    const d = new Date(t);
    return d.toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getLatestCollectionDate(customer) {
    if (!Array.isArray(customer?.collections) || !customer.collections.length) return "";
    let latest = null;
    let latestTime = 0;
    customer.collections.forEach(payment => {
        const value = payment?.createdAt || payment?.paymentDate || payment?.date;
        const t = dateTimeValue(value);
        if (t > latestTime) {
            latestTime = t;
            latest = value;
        }
    });
    return formatDueDate(latest);
}

/* =====================================================
   SUMMARY
===================================================== */

function renderSummary() {
    const snapshot = window.JRDueCore
        ? JRDueCore.getCanonicalSnapshot(getCustomers(), getSales(), getCollections())
        : { totalCurrentDue: dueCustomers.reduce((t, c) => t + (Number(c.currentDue) || 0), 0), totalCollected: 0 };

    const totalDue = Number(snapshot.totalCurrentDue) || 0;
    const totalCollected = getDateFilteredCollections().reduce((sum, payment) => sum + (Number(payment.amount ?? payment.paidAmount ?? payment.paymentAmount) || 0), 0);
    const from = document.getElementById("dueFromDate")?.value || "";
    const to = document.getElementById("dueToDate")?.value || "";
    const dueSales = getSales().filter(sale => {
        if (!(Number(sale?.dueAmount ?? sale?.due ?? 0) > 0)) return false;
        const day = String(sale.saleDate || sale.date || sale.createdAt || "").slice(0, 10);
        return (!from || (day && day >= from)) && (!to || (day && day <= to));
    });
    const filteredDueCustomers = filterDueActivityByDate(dueCustomers);

    setText("totalDue", money(totalDue));
    setText("totalCollected", money(totalCollected));
    setText("customerCount", String(filteredDueCustomers.length));
    setText("dueTransactionCount", String(dueSales.length));
    setText("dueListCount", `${filteredDueCustomers.length} Customers`);
}



function setupDueDateFilter() {
    const apply = () => {
        const from = document.getElementById("dueFromDate")?.value || "";
        const to = document.getElementById("dueToDate")?.value || "";
        if (from && to && from > to) { alert("From date must be before or equal to To date."); return; }
        const summary = document.getElementById("dueDateFilterSummary");
        if (summary) summary.textContent = from || to ? `Activity filtered: ${from || "earliest"} to ${to || "latest"}. Collected total reflects this date range.` : "All dates";
        filterDueCustomers();
        renderSummary();
    };
    document.getElementById("dueApplyDateFilter")?.addEventListener("click", apply);
    document.getElementById("dueClearDateFilter")?.addEventListener("click", () => {
        const from = document.getElementById("dueFromDate"); const to = document.getElementById("dueToDate");
        if (from) from.value = ""; if (to) to.value = ""; apply();
    });
}

function getDateFilteredCollections() {
    const from = document.getElementById("dueFromDate")?.value || "";
    const to = document.getElementById("dueToDate")?.value || "";
    return getCollections().filter(payment => {
        const day = String(payment.paymentDate || payment.date || payment.createdAt || "").slice(0,10);
        return (!from || (day && day >= from)) && (!to || (day && day <= to));
    });
}

function filterDueActivityByDate(list) {
    const from = document.getElementById("dueFromDate")?.value || "";
    const to = document.getElementById("dueToDate")?.value || "";
    if (!from && !to) return list || [];
    const sales = getSales();
    return (list || []).filter(customer => {
        const key = String(customer.key || customer.id || "");
        const name = normalizeName(customer.name || "");
        const saleHit = sales.some(sale => {
            const saleName = normalizeName(getPaymentName(sale));
            const day = String(sale.saleDate || sale.date || sale.createdAt || "").slice(0,10);
            const same = (sale.customerId != null && String(sale.customerId) === key) || (saleName && saleName === name);
            return same && (!from || (day && day >= from)) && (!to || (day && day <= to));
        });
        const paymentHit = getDateFilteredCollections().some(payment => {
            const paymentName = normalizeName(getPaymentName(payment));
            const paymentId = String(payment.customerId || payment.customerKey || payment.customer?.id || "");
            return (paymentId && paymentId === key) || (paymentName && paymentName === name);
        });
        return saleHit || paymentHit;
    });
}

/* =====================================================
   DUE LIST
===================================================== */

function renderDueList(
    list = dueCustomers
) {

    list = filterDueActivityByDate(list);

    const dueList =
        document.getElementById(
            "dueList"
        );


    const emptyState =
        document.getElementById(
            "emptyState"
        );


    if (!dueList) {

        return;

    }


    dueList.innerHTML =
        "";


    if (
        !list ||
        list.length === 0
    ) {

        if (emptyState) {

            emptyState.style.display =
                "block";

        }

        return;

    }


    if (emptyState) {

        emptyState.style.display =
            "none";

    }


    list.forEach(
        customer => {

            const card =
                document.createElement(
                    "div"
                );


            card.className =
                "due-card";


            card.dataset.key =
                customer.key;


            card.innerHTML = `

                <div class="due-card-main">

                    <div class="due-avatar">

                        ${escapeHTML(
                            getInitial(
                                customer.name
                            )
                        )}

                    </div>


                    <div class="due-customer-info">

                        <h3>

                            ${escapeHTML(
                                customer.name
                            )}

                        </h3>


                        <p>

                            <span class="material-icons">
                                phone
                            </span>

                            ${escapeHTML(
                                customer.phone ||
                                "No phone"
                            )}

                        </p>


                        <div class="due-meta">

                            <span>

                                ${
                                    customer.sales.length
                                }

                                Due Sale

                                ${
                                    customer.sales.length !== 1
                                        ? "s"
                                        : ""
                                }

                            </span>


                            <span>

                                Collected:

                                ${money(
                                    customer.collected
                                )}

                            </span>

                            ${getLatestCollectionDate(customer) ? `
                                <span>
                                    Last Collection: ${escapeHTML(getLatestCollectionDate(customer))}
                                </span>
                            ` : ""}

                        </div>

                    </div>


                    <div class="due-card-amount">

                        <span>
                            Current Due
                        </span>

                        <strong>

                            ${money(
                                customer.currentDue
                            )}

                        </strong>

                    </div>

                </div>


                <div class="due-card-footer">

                    <span>

                        Total Due Sales:

                        <strong>

                            ${money(
                                customer.dueSalesValue
                            )}

                        </strong>

                    </span>


                    <span class="view-due">

                        View Details

                        <span class="material-icons">
                            chevron_right
                        </span>

                    </span>

                </div>

            `;


            card.addEventListener(
                "click",
                () => {

                    openCustomerDue(
                        customer.key
                    );

                }
            );


            dueList.appendChild(
                card
            );

        }
    );

}


/* =====================================================
   OPEN CUSTOMER DUE
===================================================== */

function openCustomerDue(
    customerKey
) {

    const customer =
        dueCustomers.find(
            item =>
                item.key ===
                customerKey
        );


    if (!customer) {

        return;

    }


    selectedCustomer =
        customer;


    renderCustomerModal(
        customer
    );


    // New collection form defaults: today, Cash, and empty note.
    const collectionDate = document.getElementById("collectionDate");
    if (collectionDate) collectionDate.value = getToday();

    const collectionMethod = document.getElementById("collectionMethod");
    if (collectionMethod) collectionMethod.value = "Cash";

    const collectionNote = document.getElementById("collectionNote");
    if (collectionNote) collectionNote.value = "";


    const modal =
        document.getElementById(
            "dueModal"
        );


    if (modal) {

        modal.classList.add(
            "show"
        );

        modal.style.display =
            "flex";

    }

}


/* =====================================================
   CUSTOMER MODAL
===================================================== */

function renderCustomerModal(
    customer
) {

    setText(
        "modalCustomerName",
        customer.name
    );


    setText(
        "modalCustomerPhone",
        customer.phone ||
        "-"
    );


    setText(
        "modalCustomerDue",
        money(
            customer.currentDue
        )
    );


    setText(
        "modalTotalSales",
        money(
            customer.totalSales
        )
    );


    /*
       Paid from sales
       +
       Due collection
    */

    const salePaid =
        customer.sales.reduce(
            (
                total,
                sale
            ) => {

                return (
                    total +
                    (
                        Number(
                            sale.paidAmount
                        ) || 0
                    )
                );

            },
            0
        );


    const totalPaid =
        salePaid +
        customer.collected;


    setText(
        "modalPaid",
        money(
            totalPaid
        )
    );


    setText(
        "modalDue",
        money(
            customer.currentDue
        )
    );


    renderHistory(
        customer
    );

}


/* =====================================================
   HISTORY
===================================================== */

function renderHistory(
    customer
) {

    const history =
        document.getElementById(
            "modalHistory"
        );


    const empty =
        document.getElementById(
            "emptyLedger"
        );


    if (!history) {

        return;

    }


    history.innerHTML =
        "";


    const entries = [];


    /* =================================================
       OPENING DUE
    ================================================= */

    if (
        Number(
            customer.openingDue
        ) > 0
    ) {

        entries.push({

            type:
                "opening",

            date:
                findCustomerCreatedDate(
                    customer
                ),

            amount:
                Number(
                    customer.openingDue
                ) || 0

        });

    }


    /* =================================================
       DUE SALES
    ================================================= */

    customer.sales.forEach(
        sale => {

            entries.push({

                type:
                    "sale",

                date:
                    sale.saleDate ||
                    sale.createdAt,

                amount:
                    Number(
                        sale.grandTotal
                    ) || 0,

                paid:
                    Number(
                        sale.paidAmount
                    ) || 0,

                due:
                    Number(
                        sale.dueAmount
                    ) || 0,

                sale:
                    sale

            });

        }
    );


    /* =================================================
       COLLECTIONS
    ================================================= */

    customer.collections.forEach(
        payment => {

            entries.push({

                type:
                    "collection",

                date:
                    payment.paymentDate ||
                    payment.date ||
                    payment.createdAt,

                amount:
                    Number(
                        payment.amount
                    ) || 0,

                note:
                    payment.note ||
                    "",

                paymentMethod:
                    payment.paymentMethod ||
                    ""

            });

        }
    );


    /* =================================================
       SORT
    ================================================= */

    entries.sort(
        (
            a,
            b
        ) => {

            return (
                new Date(
                    b.date || 0
                ) -
                new Date(
                    a.date || 0
                )
            );

        }
    );


    setText(
        "modalHistoryCount",
        String(
            entries.length
        )
    );


    if (
        entries.length === 0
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


    entries.forEach(
        entry => {

            const item =
                document.createElement(
                    "div"
                );


            item.className =
                "history-item";


            /* =========================================
               OPENING DUE
            ========================================= */

            if (
                entry.type ===
                "opening"
            ) {

                item.innerHTML = `

                    <div class="history-icon sale-history">

                        <span class="material-icons">
                            account_balance_wallet
                        </span>

                    </div>


                    <div class="history-info">

                        <strong>
                            Opening Due
                        </strong>


                        <span>

                            ${formatDate(
                                entry.date
                            )}

                        </span>


                        <small>
                            Previous outstanding balance
                        </small>

                    </div>


                    <div class="history-amount due-history-amount">

                        ${money(
                            entry.amount
                        )}

                    </div>

                `;

            }


            /* =========================================
               SALE
            ========================================= */

            else if (
                entry.type ===
                "sale"
            ) {

                item.innerHTML = `

                    <div class="history-icon sale-history">

                        <span class="material-icons">
                            receipt_long
                        </span>

                    </div>


                    <div class="history-info">

                        <strong>
                            Due Sale
                        </strong>


                        <span>

                            ${formatDate(
                                entry.date
                            )}

                        </span>


                        <small>

                            Bill:
                            ${money(
                                entry.amount
                            )}

                            &nbsp; | &nbsp;

                            Paid:
                            ${money(
                                entry.paid
                            )}

                            &nbsp; | &nbsp;

                            Due:
                            ${money(
                                entry.due
                            )}

                        </small>

                    </div>


                    <div class="history-amount due-history-amount">

                        ${money(
                            entry.due
                        )}

                    </div>

                `;

            }


            /* =========================================
               COLLECTION
            ========================================= */

            else {

                item.innerHTML = `

                    <div class="history-icon payment-history">

                        <span class="material-icons">
                            payments
                        </span>

                    </div>


                    <div class="history-info">

                        <strong>
                            Due Collection
                        </strong>


                        <span>

                            ${formatDate(
                                entry.date
                            )}

                        </span>


                        ${
                            entry.paymentMethod
                                ? `
                                    <small class="history-meta">
                                        ${escapeHTML(entry.paymentMethod)}
                                    </small>
                                `
                                : ""
                        }

                        ${
                            entry.note
                                ? `
                                    <small class="history-meta">
                                        ${escapeHTML(entry.note)}
                                    </small>
                                `
                                : ""
                        }

                    </div>


                    <div class="history-amount paid-history-amount">

                        +${money(
                            entry.amount
                        )}

                    </div>

                `;

            }


            history.appendChild(
                item
            );

        }
    );

}


/* =====================================================
   COLLECT DUE
===================================================== */

function collectDue() {

    if (!selectedCustomer) {

        alert(
            "Please select a customer."
        );

        return;

    }


    const input =
        document.getElementById(
            "collectionAmount"
        );


    const amount =
        Number(
            input?.value
        ) || 0;


    if (
        !Number.isFinite(
            amount
        ) ||
        amount <= 0
    ) {

        alert(
            "Please enter a valid payment amount."
        );

        input?.focus();

        return;

    }


    const currentDue =
        Number(
            selectedCustomer.currentDue
        ) || 0;


    if (
        currentDue <= 0
    ) {

        alert(
            "Customer has no current due."
        );

        return;

    }


    if (
        amount >
        currentDue
    ) {

        alert(
            `Payment cannot be more than current due (${money(currentDue)}).`
        );

        return;

    }


    const collections =
        getCollections();


    /*
       SAME STORAGE used everywhere:

       jrDuePayments
    */

    collections.push({

        id:
            Date.now(),

        customerId:
            selectedCustomer.id ||
            findCustomerId(
                selectedCustomer
            ),

        customer: {

            name:
                selectedCustomer.name,

            mobile:
                selectedCustomer.phone ||
                "",

            phone:
                selectedCustomer.phone ||
                ""

        },

        name:
            selectedCustomer.name,

        phone:
            selectedCustomer.phone ||
            "",

        amount:
            amount,

        paymentDate:
            document.getElementById("collectionDate")?.value || getToday(),

        date:
            document.getElementById("collectionDate")?.value || getToday(),

        paymentMethod:
            document.getElementById("collectionMethod")?.value || "Cash",

        note:
            document.getElementById("collectionNote")?.value?.trim() || "",

        createdAt:
            new Date().toISOString()

    });


    localStorage.setItem(
        COLLECTION_KEY,
        JSON.stringify(
            collections
        )
    );

    if (window.JRDueCore) {
        JRDueCore.syncStoredCustomerDue();
    }

    if (input) {

        input.value =
            "";

    }

    const collectionDate = document.getElementById("collectionDate");
    if (collectionDate) collectionDate.value = "";

    const collectionMethod = document.getElementById("collectionMethod");
    if (collectionMethod) collectionMethod.value = "Cash";

    const collectionNote = document.getElementById("collectionNote");
    if (collectionNote) collectionNote.value = "";


    /*
       Recalculate everything
    */

    loadDueData();


    /*
       Find updated customer
    */

    const updated =
        dueCustomers.find(
            item =>
                item.key ===
                selectedCustomer.key
        );


    /*
       Fully paid
    */

    if (!updated) {

        closeDueModal();


        alert(
            "Due payment collected successfully. Customer due is fully paid."
        );

        return;

    }


    selectedCustomer =
        updated;


    renderCustomerModal(
        updated
    );


    alert(
        `৳${amount.toFixed(2)} payment collected successfully.`
    );

}


/* =====================================================
   FIND CUSTOMER ID
===================================================== */

function findCustomerId(
    dueCustomer
) {

    const customers =
        getCustomers();


    const found =
        customers.find(
            customer => {

                if (
                    dueCustomer.id &&
                    String(
                        customer.id
                    ) ===
                    String(
                        dueCustomer.id
                    )
                ) {

                    return true;

                }


                const customerPhone =
                    window.JRDueCore
                        ? JRDueCore.normalizePhone(
                            customer.mobile || customer.phone || ""
                        )
                        : String(
                            customer.mobile ||
                            customer.phone ||
                            ""
                        ).trim();


                const duePhone =
                    String(
                        dueCustomer.phone ||
                        ""
                    ).trim();


                if (
                    customerPhone &&
                    duePhone
                ) {

                    return (
                        customerPhone ===
                        duePhone
                    );

                }


                return (
                    normalizeName(
                        customer.name
                    ) ===
                    normalizeName(
                        dueCustomer.name
                    )
                );

            }
        );


    return found
        ? found.id
        : null;

}


/* =====================================================
   NEW SALE
===================================================== */

function newSaleFromDue() {

    if (!selectedCustomer) {

        alert(
            "Customer not selected."
        );

        return;

    }


    const customerData = {

        id:
            selectedCustomer.id ||
            null,

        name:
            selectedCustomer.name ||
            "",

        phone:
            selectedCustomer.phone ||
            "",

        mobile:
            selectedCustomer.phone ||
            "",

        address:
            selectedCustomer.address ||
            ""

    };


    localStorage.setItem(
        "selectedSaleCustomer",
        JSON.stringify(
            customerData
        )
    );


    window.location.href =
        "sale.html";

}


/* =====================================================
   SEARCH
===================================================== */

function filterDueCustomers() {

    const input =
        document.getElementById(
            "searchInput"
        );


    const keyword =
        String(
            input?.value ||
            ""
        )
        .trim()
        .toLowerCase();


    if (!keyword) {

        renderDueList(
            dueCustomers
        );

        return;

    }


    const filtered =
        dueCustomers.filter(
            customer => {

                const name =
                    String(
                        customer.name ||
                        ""
                    ).toLowerCase();


                const phone =
                    String(
                        customer.phone ||
                        ""
                    ).toLowerCase();


                const saleMatch =
                    customer.sales.some(
                        sale =>
                            String(
                                sale.id ||
                                sale.invoiceNo ||
                                ""
                            )
                            .toLowerCase()
                            .includes(
                                keyword
                            )
                    );


                return (
                    name.includes(
                        keyword
                    ) ||
                    phone.includes(
                        keyword
                    ) ||
                    saleMatch
                );

            }
        );


    renderDueList(
        filtered
    );

}


/* =====================================================
   OPEN SEARCH
===================================================== */

function openSearch() {

    const container =
        document.getElementById(
            "searchContainer"
        );


    const input =
        document.getElementById(
            "searchInput"
        );


    if (container) {

        container.classList.add(
            "show"
        );

        container.style.display =
            "flex";

    }


    setTimeout(
        () => {

            input?.focus();

        },
        100
    );

}


/* =====================================================
   CLOSE SEARCH
===================================================== */

function closeSearchBox() {

    const container =
        document.getElementById(
            "searchContainer"
        );


    const input =
        document.getElementById(
            "searchInput"
        );


    if (input) {

        input.value =
            "";

    }


    if (container) {

        container.classList.remove(
            "show"
        );

        container.style.display =
            "none";

    }


    renderDueList(
        dueCustomers
    );

}


/* =====================================================
   CLOSE MODAL
===================================================== */

function closeDueModal() {

    const modal =
        document.getElementById(
            "dueModal"
        );


    if (!modal) {

        return;

    }


    modal.classList.remove(
        "show"
    );


    modal.style.display =
        "none";


    selectedCustomer =
        null;


    const input =
        document.getElementById(
            "collectionAmount"
        );


    if (input) {

        input.value =
            "";

    }

}


/* =====================================================
   GET CUSTOMERS
===================================================== */

function getCustomers() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    CUSTOMER_KEY
                )
            );


        return Array.isArray(
            data
        )
            ? data
            : [];

    }

    catch (error) {

        console.error(
            "Unable to read customers:",
            error
        );

        return [];

    }

}


/* =====================================================
   GET SALES
===================================================== */

function getSales() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    SALES_KEY
                )
            );


        return Array.isArray(
            data
        )
            ? data
            : [];

    }

    catch (error) {

        console.error(
            "Unable to read sales:",
            error
        );

        return [];

    }

}


/* =====================================================
   GET COLLECTIONS

   IMPORTANT:
   ONLY jrDuePayments

   jrDueCollections is intentionally
   NOT read.
===================================================== */

function getCollections() {

    try {

        const data =
            JSON.parse(
                localStorage.getItem(
                    COLLECTION_KEY
                )
            );


        return Array.isArray(
            data
        )
            ? data
            : [];

    }

    catch (error) {

        console.error(
            "Unable to read due payments:",
            error
        );

        return [];

    }

}


/* =====================================================
   CUSTOMER KEY
===================================================== */

function getCustomerKey(
    name,
    phone
) {

    const cleanPhone =
        window.JRDueCore
            ? JRDueCore.normalizePhone(phone)
            : String(phone || "").trim();


    const cleanName =
        normalizeName(
            name
        );


    /*
       Phone gets priority.
    */

    if (
        cleanPhone
    ) {

        return (
            `phone:${cleanPhone}`
        );

    }


    return (
        `name:${cleanName}`
    );

}


/* =====================================================
   NORMALIZE NAME
===================================================== */

function normalizeName(
    name
) {

    return String(
        name ||
        ""
    )
    .trim()
    .toLowerCase();

}


/* =====================================================
   PAYMENT NAME
===================================================== */

function getPaymentName(
    payment
) {

    if (
        payment.customer &&
        payment.customer.name
    ) {

        return String(
            payment.customer.name
        ).trim();

    }


    return String(
        payment.name ||
        ""
    ).trim();

}


/* =====================================================
   PAYMENT PHONE
===================================================== */

function getPaymentPhone(
    payment
) {

    const phone = payment?.customer
        ? (payment.customer.mobile || payment.customer.phone || "")
        : (payment?.phone || "");

    return window.JRDueCore
        ? JRDueCore.normalizePhone(phone)
        : String(phone).trim();

}


/* =====================================================
   LATEST DATE
===================================================== */

function getLatestDate(
    customer
) {

    const dates = [];


    if (
        customer.sales &&
        customer.sales.length
    ) {

        customer.sales.forEach(
            sale => {

                dates.push(
                    new Date(
                        sale.saleDate ||
                        sale.createdAt ||
                        0
                    ).getTime()
                );

            }
        );

    }


    if (
        customer.collections &&
        customer.collections.length
    ) {

        customer.collections.forEach(
            payment => {

                dates.push(
                    new Date(
                        payment.paymentDate ||
                        payment.date ||
                        payment.createdAt ||
                        0
                    ).getTime()
                );

            }
        );

    }


    if (
        dates.length === 0
    ) {

        return 0;

    }


    return Math.max(
        ...dates
    );

}


/* =====================================================
   FIND CUSTOMER CREATED DATE
===================================================== */

function findCustomerCreatedDate(
    customer
) {

    const customers =
        getCustomers();


    const found =
        customers.find(
            item =>
                String(
                    item.id
                ) ===
                String(
                    customer.id
                )
        );


    return found?.createdAt ||
        getToday();

}


/* =====================================================
   TODAY
===================================================== */

function getToday() {

    const date =
        new Date();


    const year =
        date.getFullYear();


    const month =
        String(
            date.getMonth() + 1
        )
        .padStart(
            2,
            "0"
        );


    const day =
        String(
            date.getDate()
        )
        .padStart(
            2,
            "0"
        );


    return (
        `${year}-${month}-${day}`
    );

}


/* =====================================================
   MONEY
===================================================== */

function money(
    value
) {

    return (
        "৳" +
        Number(
            value || 0
        ).toLocaleString(
            "en-BD",
            {
                minimumFractionDigits:
                    2,

                maximumFractionDigits:
                    2
            }
        )
    );

}


/* =====================================================
   SET TEXT
===================================================== */

function setText(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (element) {

        element.textContent =
            value;

    }

}


/* =====================================================
   INITIAL
===================================================== */

function getInitial(
    name
) {

    const text =
        String(
            name ||
            "C"
        ).trim();


    return (
        text.charAt(
            0
        ).toUpperCase() ||
        "C"
    );

}


/* =====================================================
   DATE FORMAT
===================================================== */

function formatDate(
    value
) {

    if (!value) {

        return "-";

    }


    /*
       Correctly handle YYYY-MM-DD
    */

    if (
        /^\d{4}-\d{2}-\d{2}$/.test(
            String(value)
        )
    ) {

        const parts =
            String(value)
            .split("-")
            .map(Number);


        const date =
            new Date(
                parts[0],
                parts[1] - 1,
                parts[2]
            );


        return date.toLocaleDateString(
            "en-GB",
            {
                day:
                    "2-digit",

                month:
                    "short",

                year:
                    "numeric"
            }
        );

    }


    const date =
        new Date(
            value
        );


    if (
        Number.isNaN(
            date.getTime()
        )
    ) {

        return String(
            value
        );

    }


    return date.toLocaleDateString(
        "en-GB",
        {
            day:
                "2-digit",

            month:
                "short",

            year:
                "numeric"
        }
    );

}


/* =====================================================
   HTML ESCAPE
===================================================== */

function escapeHTML(
    value
) {

    return String(
        value ??
        ""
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
   BACK
===================================================== */

function goBack() {

    if (
        document.referrer &&
        document.referrer !==
        window.location.href
    ) {

        window.history.back();

        return;

    }


    window.location.href =
        "dashboard.html";

}


/* =====================================================
   END
===================================================== */