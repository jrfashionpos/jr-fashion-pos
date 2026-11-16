/* =====================================================
   JR POS
   CUSTOMER MANAGEMENT
   CLEAN FINAL JS

   FEATURES:
   - Add Customer
   - Edit Customer
   - Delete Customer
   - Search
   - Sort
   - View Details
   - Customer Ledger

   DUE:
   - Opening Due
   - Due Sales
   - Due Collection
   - Current Due

   IMPORTANT:
   Due Collection source:
   jrDuePayments

   CURRENT DUE FORMULA:

   Opening Due
   + Due Sale Outstanding
   - Due Collection
   = Current Due
===================================================== */

"use strict";


/* =====================================================
   STORAGE
===================================================== */

const CUSTOMER_KEY = "jrCustomers";
const SALES_KEY = "jrSales";
const COLLECTION_KEY = "jrDuePayments";


/* =====================================================
   GLOBAL
===================================================== */

let customers = [];
let sales = [];
let collections = [];

let selectedCustomerId = null;
let editingCustomerId = null;

let sortNewest = true;


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {

        loadData();

        setupSearch();

        setupCustomerDateFilter();

        setupCustomerForm();

        setupModalEvents();

        renderCustomers();

    }
);


/* =====================================================
   LOAD ALL DATA
===================================================== */

function loadData() {

    customers = getCustomers();

    sales = getSales();

    collections = getCollections();

    // Keep stored due fields synchronized for every screen/report.
    if (window.JRDueCore) {
        customers = JRDueCore.syncStoredCustomerDue();
    }
}


/* =====================================================
   GET CUSTOMERS
===================================================== */

function getCustomers() {

    try {

        const saved =
            localStorage.getItem(
                CUSTOMER_KEY
            );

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
            "Customer load error:",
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

        const saved =
            localStorage.getItem(
                SALES_KEY
            );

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
            "Sales load error:",
            error
        );

        return [];

    }

}


/* =====================================================
   GET DUE COLLECTIONS

   SOURCE:
   jrDuePayments

   IMPORTANT:
   jrDueCollections is NOT USED.
===================================================== */

function getCollections() {

    try {

        const saved =
            localStorage.getItem(
                COLLECTION_KEY
            );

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
            "Due collection load error:",
            error
        );

        return [];

    }

}


/* =====================================================
   SAVE CUSTOMERS
===================================================== */

function saveCustomers() {

    localStorage.setItem(
        CUSTOMER_KEY,
        JSON.stringify(customers)
    );

}


/* =====================================================
   FORM SETUP
===================================================== */

function setupCustomerForm() {

    const form =
        document.getElementById(
            "customerForm"
        );

    if (!form) {
        return;
    }

    form.addEventListener(
        "submit",
        saveCustomer
    );

}


/* =====================================================
   SAVE CUSTOMER
===================================================== */

function saveCustomer(event) {

    event.preventDefault();


    const name =
        document
            .getElementById("customerName")
            ?.value
            .trim();


    if (!name) {

        showToast(
            "Customer name is required",
            "error"
        );

        return;

    }


    const phone =
        document
            .getElementById("customerPhone")
            ?.value
            .trim() || "";


    const address =
        document
            .getElementById("customerAddress")
            ?.value
            .trim() || "";


    const openingDue =
        Number(
            document
                .getElementById(
                    "customerOpeningDue"
                )
                ?.value
        ) || 0;


    const notes =
        document
            .getElementById("customerNotes")
            ?.value
            .trim() || "";


    /* =================================================
       EDIT CUSTOMER
    ================================================= */

    if (editingCustomerId !== null) {

        const index =
            customers.findIndex(
                customer =>
                    String(customer.id) ===
                    String(editingCustomerId)
            );


        if (index !== -1) {

            customers[index] = {

                ...customers[index],

                name,
                phone,
                address,
                openingDue,
                notes

            };

        }


        showToast(
            "Customer updated successfully"
        );

    }


    /* =================================================
       ADD CUSTOMER
    ================================================= */

    else {

        const customer = {

            id:
                Date.now().toString(),

            name,

            phone,

            address,

            openingDue,

            notes,

            createdAt:
                new Date().toISOString()

        };


        customers.push(
            customer
        );


        showToast(
            "Customer added successfully"
        );

    }


    saveCustomers();

    loadData();

    renderCustomers();

    closeCustomerModal();

}


/* =====================================================
   RENDER CUSTOMERS
===================================================== */

function setupCustomerDateFilter() {
    const apply = () => {
        const from = document.getElementById("customersFromDate")?.value || "";
        const to = document.getElementById("customersToDate")?.value || "";
        if (from && to && from > to) { alert("From date must be before or equal to To date."); return; }
        const summary = document.getElementById("customersDateFilterSummary");
        if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
        renderCustomers();
    };
    document.getElementById("customersApplyDateFilter")?.addEventListener("click", apply);
    document.getElementById("customersClearDateFilter")?.addEventListener("click", () => {
        const from = document.getElementById("customersFromDate"); const to = document.getElementById("customersToDate");
        if (from) from.value = ""; if (to) to.value = ""; apply();
    });
}

function renderCustomers() {

    const list =
        document.getElementById(
            "customerList"
        );


    const empty =
        document.getElementById(
            "emptyCustomer"
        );


    if (!list) {
        return;
    }


    const searchInput =
        document.getElementById(
            "customerSearch"
        );


    const search =
        (
            searchInput?.value || ""
        )
            .trim()
            .toLowerCase();


    let filtered =
        customers.filter(
            customer => {

                const from = document.getElementById("customersFromDate")?.value || "";
                const to = document.getElementById("customersToDate")?.value || "";
                const customerDate = String(customer.createdAt || customer.addDate || customer.date || "").slice(0, 10);
                if ((from && (!customerDate || customerDate < from)) || (to && (!customerDate || customerDate > to))) return false;
                if (!search) {
                    return true;
                }


                const name =
                    String(
                        customer.name || ""
                    )
                        .toLowerCase();


                const phone =
                    String(
                        customer.phone || ""
                    )
                        .toLowerCase();


                return (
                    name.includes(search) ||
                    phone.includes(search)
                );

            }
        );


    /* =================================================
       SORT
    ================================================= */

    filtered.sort(
        (a, b) => {

            const dateA =
                new Date(
                    a.createdAt || 0
                ).getTime();


            const dateB =
                new Date(
                    b.createdAt || 0
                ).getTime();


            return sortNewest
                ? dateB - dateA
                : dateA - dateB;

        }
    );


    list.innerHTML = "";


    updateCustomerCount(
        filtered.length
    );


    updateSummary();


    if (!filtered.length) {

        list.style.display =
            "none";


        if (empty) {

            empty.style.display =
                "block";

        }

        return;

    }


    list.style.display =
        "flex";


    if (empty) {

        empty.style.display =
            "none";

    }


    filtered.forEach(
        customer => {

            list.appendChild(
                createCustomerCard(
                    customer
                )
            );

        }
    );

}


/* =====================================================
   CUSTOMER CARD
===================================================== */

function createCustomerCard(
    customer
) {

    const card =
        document.createElement(
            "article"
        );


    card.className =
        "customer-card";


    const stats =
        getCustomerStats(
            customer
        );


    const name =
        customer.name ||
        "Unnamed Customer";


    const avatar =
        getInitial(
            name
        );


    card.innerHTML = `

        <div class="customer-top">

            <div class="customer-main">

                <div class="customer-avatar">

                    ${escapeHTML(
                        avatar
                    )}

                </div>


                <div>

                    <div class="customer-name">

                        ${escapeHTML(
                            name
                        )}

                    </div>


                    <div class="customer-phone">

                        <span class="material-icons">
                            phone
                        </span>

                        ${escapeHTML(
                            customer.phone ||
                            customer.mobile ||
                            "No phone number"
                        )}

                    </div>

                </div>

            </div>


            <div class="customer-due">

                <span>
                    Current Due
                </span>

                <strong>

                    ${formatMoney(
                        stats.currentDue
                    )}

                </strong>

            </div>

        </div>


        <div class="customer-stats">

            <div class="customer-stat">

                <span>
                    Due Sales
                </span>

                <strong>

                    ${stats.dueSaleCount}

                </strong>

            </div>


            <div class="customer-stat">

                <span>
                    Due Collected
                </span>

                <strong>

                    ${formatMoney(
                        stats.collected
                    )}

                </strong>

            </div>


            <div class="customer-stat">

                <span>
                    Total Due Sales
                </span>

                <strong>

                    ${formatMoney(
                        stats.totalDueSales
                    )}

                </strong>

            </div>


            <div class="customer-stat">

                <span>
                    Total Sales
                </span>

                <strong>

                    ${formatMoney(
                        stats.totalSales
                    )}

                </strong>

            </div>

        </div>


        <div class="customer-card-bottom">

            <span class="customer-status">

                ${stats.dueSaleCount}

                Due Sale${

                    stats.dueSaleCount === 1
                        ? ""
                        : "s"

                }

            </span>


            <button
                type="button"
                class="view-details-btn">

                View Details

                <span class="material-icons">
                    chevron_right
                </span>

            </button>

        </div>

    `;


    const button =
        card.querySelector(
            ".view-details-btn"
        );


    button?.addEventListener(
        "click",
        event => {

            event.stopPropagation();

            openCustomerDetails(
                customer.id
            );

        }
    );


    return card;

}


/* =====================================================
   CUSTOMER STATS

   CURRENT DUE:

   Opening Due
   + Due Sales
   - Due Collection
===================================================== */

function getCustomerStats(
    customer
) {

    const customerSales =
        sales.filter(
            sale =>
                saleBelongsToCustomer(
                    sale,
                    customer
                )
        );


    let totalSales = 0;

    let totalPaid = 0;

    let totalDueSales = 0;

    let dueSaleCount = 0;


    /* =================================================
       SALES
    ================================================= */

    customerSales.forEach(
        sale => {

            const total =
                getSaleTotal(
                    sale
                );


            const paid =
                getSalePaid(
                    sale
                );


            const due =
                getSaleDue(
                    sale
                );


            totalSales +=
                total;


            totalPaid +=
                paid;


            if (
                due > 0
            ) {

                totalDueSales +=
                    due;

                dueSaleCount++;

            }

        }
    );


    /* =================================================
       OPENING DUE
    ================================================= */

    const openingDue =
        Number(
            customer.openingDue ??
            customer.openingBalance ??
            0
        ) || 0;


    /* =================================================
       DUE COLLECTION

       IMPORTANT:
       Read from jrDuePayments
    ================================================= */

    const collected =
        getCustomerCollections(
            customer
        );


    /* =================================================
       CURRENT DUE
    ================================================= */

    // Single source of truth used by Due List and Customer List.
    const currentDue =
        window.JRDueCore
            ? JRDueCore.getCustomerCurrentDue(
                customer,
                customers,
                sales,
                collections
            )
            : Math.max(0, openingDue + totalDueSales - collected);


    return {

        totalSales,

        totalPaid,

        totalDueSales,

        dueSaleCount,

        collected,

        currentDue

    };

}


/* =====================================================
   GET CUSTOMER COLLECTIONS

   MATCH PRIORITY:

   1. customerId
   2. customer.id
   3. phone
   4. name
===================================================== */

function getCustomerCollections(
    customer
) {

    if (
        !Array.isArray(
            collections
        ) ||
        !collections.length
    ) {

        return 0;

    }


    return collections.reduce(
        (
            total,
            payment
        ) => {

            if (!payment) {

                return total;

            }


            const amount =
                Number(
                    payment.amount
                ) || 0;


            if (
                amount <= 0
            ) {

                return total;

            }


            let matched =
                false;


            /* =========================================
               1. CUSTOMER ID
            ========================================= */

            if (
                payment.customerId !==
                    undefined &&
                payment.customerId !==
                    null &&
                payment.customerId !== ""
            ) {

                if (
                    String(
                        payment.customerId
                    ) ===
                    String(
                        customer.id
                    )
                ) {

                    matched =
                        true;

                }

            }


            /* =========================================
               2. CUSTOMER OBJECT ID
            ========================================= */

            if (
                !matched &&
                payment.customer &&
                typeof payment.customer ===
                    "object"
            ) {

                if (
                    payment.customer.id !==
                        undefined &&
                    String(
                        payment.customer.id
                    ) ===
                    String(
                        customer.id
                    )
                ) {

                    matched =
                        true;

                }

            }


            /* =========================================
               3. PHONE
            ========================================= */

            if (!matched) {

                const paymentPhone =
                    String(
                        payment.customer?.mobile ||
                        payment.customer?.phone ||
                        payment.phone ||
                        ""
                    ).trim();


                const customerPhone =
                    String(
                        customer.phone ||
                        customer.mobile ||
                        ""
                    ).trim();


                if (
                    paymentPhone &&
                    customerPhone &&
                    paymentPhone ===
                    customerPhone
                ) {

                    matched =
                        true;

                }

            }


            /* =========================================
               4. NAME
            ========================================= */

            if (!matched) {

                const paymentName =
                    String(
                        payment.customer?.name ||
                        payment.name ||
                        ""
                    ).trim();


                if (
                    paymentName &&
                    normalize(
                        paymentName
                    ) ===
                    normalize(
                        customer.name
                    )
                ) {

                    matched =
                        true;

                }

            }


            if (!matched) {

                return total;

            }


            return (
                total +
                amount
            );

        },
        0
    );

}


/* =====================================================
   SALE CUSTOMER MATCH
===================================================== */

function saleBelongsToCustomer(
    sale,
    customer
) {
    // Canonical customer matching: ID -> mobile -> name.
    return window.JRDueCore
        ? JRDueCore.saleBelongsToCustomer(sale, customer)
        : false;
}

/* =====================================================
   SALE TOTAL
===================================================== */

function getSaleTotal(
    sale
) {

    return Number(
        sale?.grandTotal ??
        sale?.totalAmount ??
        sale?.total ??
        0
    ) || 0;

}


/* =====================================================
   SALE PAID
===================================================== */

function getSalePaid(
    sale
) {

    return Number(
        sale?.paidAmount ??
        sale?.paid ??
        0
    ) || 0;

}


/* =====================================================
   SALE DUE
===================================================== */

function getSaleDue(
    sale
) {

    return Number(
        sale?.dueAmount ??
        sale?.due ??
        0
    ) || 0;

}


/* =====================================================
   SUMMARY
===================================================== */

function updateSummary() {

    let dueSales =
        0;

    let collected =
        0;

    let currentDue =
        0;


    customers.forEach(
        customer => {
            const stats = getCustomerStats(customer);
            dueSales += stats.totalDueSales;
            collected += stats.collected;
        }
    );

    // Current Due is a UNIQUE customer-ledger total, so duplicate
    // customer records can never double-count the summary.
    currentDue = window.JRDueCore
        ? JRDueCore.getTotalCurrentDue(customers, sales, collections)
        : customers.reduce((sum, customer) => sum + (getCustomerStats(customer).currentDue || 0), 0);


    setText(
        "totalCustomers",
        customers.length
    );


    setMoney(
        "totalDueSales",
        dueSales
    );


    setMoney(
        "totalDueCollected",
        collected
    );


    setMoney(
        "totalCustomerDue",
        currentDue
    );

}


/* =====================================================
   SEARCH
===================================================== */

function setupSearch() {

    const input =
        document.getElementById(
            "customerSearch"
        );


    if (!input) {
        return;
    }


    input.addEventListener(
        "input",
        renderCustomers
    );

}


/* =====================================================
   TOGGLE SEARCH
===================================================== */

function toggleCustomerSearch() {

    const section =
        document.getElementById(
            "searchSection"
        );


    if (!section) {
        return;
    }


    section.classList.toggle(
        "show"
    );


    if (
        section.classList.contains(
            "show"
        )
    ) {

        const input =
            document.getElementById(
                "customerSearch"
            );


        setTimeout(
            () => {

                input?.focus();

            },
            100
        );

    }

}


/* =====================================================
   CLEAR SEARCH
===================================================== */

function clearCustomerSearch() {

    const input =
        document.getElementById(
            "customerSearch"
        );


    if (!input) {
        return;
    }


    input.value =
        "";


    renderCustomers();


    input.focus();

}


/* =====================================================
   SORT
===================================================== */

function toggleCustomerSort() {

    sortNewest =
        !sortNewest;


    setText(
        "sortText",
        sortNewest
            ? "Newest"
            : "Oldest"
    );


    renderCustomers();

}


/* =====================================================
   ADD CUSTOMER MODAL
===================================================== */

function openCustomerModal() {

    editingCustomerId =
        null;


    const form =
        document.getElementById(
            "customerForm"
        );


    form?.reset();


    setValue(
        "customerId",
        ""
    );


    setValue(
        "customerOpeningDue",
        "0"
    );


    setText(
        "customerModalTitle",
        "Add Customer"
    );


    setText(
        "saveCustomerText",
        "Save Customer"
    );


    showModal(
        "customerModal"
    );

}


/* =====================================================
   CLOSE CUSTOMER MODAL
===================================================== */

function closeCustomerModal() {

    hideModal(
        "customerModal"
    );


    editingCustomerId =
        null;

}


/* =====================================================
   EDIT SELECTED CUSTOMER
===================================================== */

function editSelectedCustomer() {

    if (
        selectedCustomerId ===
        null
    ) {

        return;

    }


    editCustomer(
        selectedCustomerId
    );

}


/* =====================================================
   EDIT CUSTOMER
===================================================== */

function editCustomer(
    id
) {

    const customer =
        customers.find(
            item =>
                String(
                    item.id
                ) ===
                String(
                    id
                )
        );


    if (!customer) {
        return;
    }


    editingCustomerId =
        customer.id;


    setValue(
        "customerName",
        customer.name || ""
    );


    setValue(
        "customerPhone",
        customer.phone || ""
    );


    setValue(
        "customerAddress",
        customer.address || ""
    );


    setValue(
        "customerOpeningDue",
        Number(
            customer.openingDue ??
            customer.openingBalance ??
            0
        )
    );


    setValue(
        "customerNotes",
        customer.notes || ""
    );


    setText(
        "customerModalTitle",
        "Edit Customer"
    );


    setText(
        "saveCustomerText",
        "Update Customer"
    );


    hideModal(
        "customerDetailsModal"
    );


    showModal(
        "customerModal"
    );

}


/* =====================================================
   CUSTOMER DETAILS
===================================================== */

function openCustomerDetails(
    id
) {

    const customer =
        customers.find(
            item =>
                String(
                    item.id
                ) ===
                String(
                    id
                )
        );


    if (!customer) {
        return;
    }


    selectedCustomerId =
        customer.id;


    const stats =
        getCustomerStats(
            customer
        );


    const name =
        customer.name ||
        "Customer";


    setText(
        "detailsAvatar",
        getInitial(
            name
        )
    );


    setText(
        "detailsName",
        name
    );


    setText(
        "detailsPhone",
        customer.phone ||
        "No phone number"
    );


    setText(
        "detailsPhoneFull",
        customer.phone ||
        "-"
    );


    setText(
        "detailsAddress",
        customer.address ||
        "-"
    );


    setMoney(
        "detailsOpeningDue",
        Number(
            customer.openingDue ??
            customer.openingBalance ??
            0
        ) || 0
    );


    setMoney(
        "detailsDue",
        stats.currentDue
    );


    setText(
        "detailsDate",
        formatDate(
            customer.createdAt
        )
    );


    setText(
        "detailsNotes",
        customer.notes ||
        "-"
    );


    showModal(
        "customerDetailsModal"
    );

}


/* =====================================================
   CLOSE CUSTOMER DETAILS
===================================================== */

function closeCustomerDetails() {

    hideModal(
        "customerDetailsModal"
    );

}


/* =====================================================
   CUSTOMER LEDGER
===================================================== */

function openCustomerLedger() {

    if (
        selectedCustomerId ===
        null
    ) {

        return;

    }


    const customer =
        customers.find(
            item =>
                String(
                    item.id
                ) ===
                String(
                    selectedCustomerId
                )
        );


    if (!customer) {
        return;
    }


    const customerSales =
        sales.filter(
            sale =>
                saleBelongsToCustomer(
                    sale,
                    customer
                )
        );


    setText(
        "ledgerCustomerName",
        customer.name ||
        "Customer"
    );


    let totalSale =
        0;

    let totalPaid =
        0;

    let totalDue =
        0;


    customerSales.forEach(
        sale => {

            totalSale +=
                getSaleTotal(
                    sale
                );


            totalPaid +=
                getSalePaid(
                    sale
                );


            totalDue +=
                getSaleDue(
                    sale
                );

        }
    );


    setMoney(
        "ledgerTotalSale",
        totalSale
    );


    setMoney(
        "ledgerTotalPaid",
        totalPaid
    );


    setMoney(
        "ledgerTotalDue",
        totalDue
    );


    renderLedger(
        customerSales
    );


    hideModal(
        "customerDetailsModal"
    );


    showModal(
        "customerLedgerModal"
    );

}


/* =====================================================
   RENDER LEDGER
===================================================== */

function renderLedger(
    customerSales
) {

    const list =
        document.getElementById(
            "ledgerList"
        );


    const empty =
        document.getElementById(
            "emptyLedger"
        );


    if (!list) {
        return;
    }


    list.innerHTML =
        "";


    if (
        !customerSales.length
    ) {

        list.style.display =
            "none";


        if (empty) {

            empty.style.display =
                "block";

        }

        return;

    }


    list.style.display =
        "flex";


    if (empty) {

        empty.style.display =
            "none";

    }


    const sorted =
        [...customerSales].sort(
            (
                a,
                b
            ) =>
                getSaleTimestamp(b) -
                getSaleTimestamp(a)
        );


    sorted.forEach(
        sale => {

            const item =
                document.createElement(
                    "div"
                );


            item.className =
                "ledger-item";


            const invoice =
                sale.invoice ||
                sale.invoiceNo ||
                sale.id ||
                "Sale";


            const total =
                getSaleTotal(
                    sale
                );


            const due =
                getSaleDue(
                    sale
                );


            const date =
                formatDate(
                    sale.saleDate ||
                    sale.date ||
                    sale.createdAt
                );


            item.innerHTML = `

                <div>

                    <strong>

                        ${escapeHTML(
                            invoice
                        )}

                    </strong>


                    <small>

                        ${escapeHTML(
                            date
                        )}

                    </small>

                </div>


                <div class="ledger-amount">

                    <strong>

                        ${formatMoney(
                            total
                        )}

                    </strong>


                    <small>

                        ${
                            due > 0

                                ? "Due: " +
                                  formatMoney(
                                      due
                                  )

                                : "Paid"

                        }

                    </small>

                </div>

            `;


            list.appendChild(
                item
            );

        }
    );

}


/* =====================================================
   CLOSE LEDGER
===================================================== */

function closeCustomerLedger() {

    hideModal(
        "customerLedgerModal"
    );

}


/* =====================================================
   DELETE CUSTOMER
===================================================== */

function deleteSelectedCustomer() {

    if (
        selectedCustomerId ===
        null
    ) {

        return;

    }


    showModal(
        "deleteModal"
    );

}


/* =====================================================
   CLOSE DELETE
===================================================== */

function closeDeleteModal() {

    hideModal(
        "deleteModal"
    );

}


/* =====================================================
   CONFIRM DELETE
===================================================== */

function confirmDeleteCustomer() {

    if (
        selectedCustomerId ===
        null
    ) {

        return;

    }


    const index =
        customers.findIndex(
            customer =>
                String(
                    customer.id
                ) ===
                String(
                    selectedCustomerId
                )
        );


    if (
        index === -1
    ) {

        closeDeleteModal();

        return;

    }


    customers.splice(
        index,
        1
    );


    saveCustomers();


    selectedCustomerId =
        null;


    closeDeleteModal();

    closeCustomerDetails();


    loadData();

    renderCustomers();


    showToast(
        "Customer deleted successfully"
    );

}


/* =====================================================
   MODAL SYSTEM
===================================================== */

function showModal(
    id
) {

    const modal =
        document.getElementById(
            id
        );


    if (!modal) {
        return;
    }


    modal.style.display =
        "flex";


    requestAnimationFrame(
        () => {

            modal.classList.add(
                "show"
            );

        }
    );


    document.body.style.overflow =
        "hidden";

}


/* =====================================================
   HIDE MODAL
===================================================== */

function hideModal(
    id
) {

    const modal =
        document.getElementById(
            id
        );


    if (!modal) {
        return;
    }


    modal.classList.remove(
        "show"
    );


    modal.style.display =
        "none";


    if (
        !document.querySelector(
            ".modal-overlay.show"
        )
    ) {

        document.body.style.overflow =
            "";

    }

}


/* =====================================================
   MODAL EVENTS
===================================================== */

function setupModalEvents() {

    document
        .querySelectorAll(
            ".modal-overlay"
        )
        .forEach(
            modal => {

                modal.addEventListener(
                    "click",
                    event => {

                        if (
                            event.target ===
                            modal
                        ) {

                            closeModalById(
                                modal.id
                            );

                        }

                    }
                );

            }
        );


    document.addEventListener(
        "keydown",
        event => {

            if (
                event.key !==
                "Escape"
            ) {

                return;

            }


            const opened =
                document.querySelector(
                    ".modal-overlay.show"
                );


            if (!opened) {
                return;
            }


            closeModalById(
                opened.id
            );

        }
    );

}


/* =====================================================
   CLOSE MODAL BY ID
===================================================== */

function closeModalById(
    id
) {

    switch (id) {

        case "customerModal":

            closeCustomerModal();

            break;


        case "customerDetailsModal":

            closeCustomerDetails();

            break;


        case "customerLedgerModal":

            closeCustomerLedger();

            break;


        case "deleteModal":

            closeDeleteModal();

            break;


        default:

            hideModal(
                id
            );

    }

}


/* =====================================================
   BACK
===================================================== */

function goBack() {

    if (
        window.history.length > 1
    ) {

        window.history.back();

    } else {

        window.location.href =
            "dashboard.html";

    }

}


/* =====================================================
   TOAST
===================================================== */

function showToast(
    message,
    type = "success"
) {

    const toast =
        document.getElementById(
            "customerToast"
        );


    const text =
        document.getElementById(
            "toastMessage"
        );


    const icon =
        document.getElementById(
            "toastIcon"
        );


    if (!toast) {
        return;
    }


    if (text) {

        text.textContent =
            message;

    }


    if (icon) {

        icon.textContent =
            type === "error"
                ? "error"
                : "check_circle";

    }


    toast.classList.add(
        "show"
    );


    clearTimeout(
        window.customerToastTimer
    );


    window.customerToastTimer =
        setTimeout(
            () => {

                toast.classList.remove(
                    "show"
                );

            },
            2200
        );

}


/* =====================================================
   HELPERS
===================================================== */

function updateCustomerCount(
    count
) {

    const element =
        document.getElementById(
            "customerCount"
        );


    if (!element) {
        return;
    }


    element.textContent =
        `${count} Customer${
            count === 1
                ? ""
                : "s"
        }`;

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
   SET VALUE
===================================================== */

function setValue(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (element) {

        element.value =
            value;

    }

}


/* =====================================================
   SET MONEY
===================================================== */

function setMoney(
    id,
    amount
) {

    setText(
        id,
        formatMoney(
            amount
        )
    );

}


/* =====================================================
   FORMAT MONEY
===================================================== */

function formatMoney(
    amount
) {

    const value =
        Number(
            amount
        ) || 0;


    return (
        "৳" +
        value.toLocaleString(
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
   FORMAT DATE
===================================================== */

function formatDate(
    value
) {

    if (!value) {

        return "-";

    }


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
   SALE TIMESTAMP
===================================================== */

function getSaleTimestamp(
    sale
) {

    const date =
        parseDate(
            sale?.saleDate ||
            sale?.date ||
            sale?.createdAt
        );


    return date
        ? date.getTime()
        : 0;

}


/* =====================================================
   PARSE DATE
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
            Number(
                parts[0]
            ),

            Number(
                parts[1]
            ) - 1,

            Number(
                parts[2]
            )
        );

    }


    const date =
        new Date(
            value
        );


    return isNaN(
        date.getTime()
    )
        ? null
        : date;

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


    return text
        ? text
            .charAt(0)
            .toUpperCase()
        : "C";

}


/* =====================================================
   NORMALIZE
===================================================== */

function normalize(
    value
) {

    return String(
        value || ""
    )
        .trim()
        .toLowerCase();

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
   PAGE SHOW

   Important for mobile WebView / APK
===================================================== */

window.addEventListener(
    "pageshow",
    () => {

        loadData();

        renderCustomers();

    }
);


/* =====================================================
   STORAGE UPDATE
===================================================== */

window.addEventListener(
    "storage",
    () => {

        loadData();

        renderCustomers();

    }
);


/* =====================================================
   END
===================================================== */