/* =====================================================
   JR FASHION POS
   SALE LIST JAVASCRIPT
   COMPLETE VERSION
===================================================== */

"use strict";


/* =====================================================
   GLOBAL
===================================================== */

let sales = [];

let selectedSaleId = null;


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener("DOMContentLoaded", function () {

    loadSales();

    setupSearch();

    setupDateFilter();

    setupModal();

    renderSales();

});


/* =====================================================
   LOAD SALES
   sale.js saves data as: jrSales
===================================================== */

function loadSales() {

    const saved =
        localStorage.getItem("jrSales");

    if (!saved) {

        sales = [];

        return;
    }


    try {

        const data =
            JSON.parse(saved);

        sales =
            Array.isArray(data)
                ? data
                : [];

    }

    catch (error) {

        console.error(
            "JR POS Sale Load Error:",
            error
        );

        sales = [];

    }

}


/* =====================================================
   SAVE SALES
===================================================== */

function saveSales() {

    localStorage.setItem(
        "jrSales",
        JSON.stringify(sales)
    );

}


/* =====================================================
   RENDER SALES
===================================================== */

function isFullyReturnedSale(sale) {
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

function renderSales(list = sales) {

    // Fully returned invoices are excluded from the active sale list.
    list = list.filter(sale => !isFullyReturnedSale(sale));
    list = filterSalesByDate(list);

    const saleList =
        document.getElementById(
            "saleList"
        );


    const emptyState =
        document.getElementById(
            "emptyState"
        );


    if (!saleList) {

        console.error(
            "saleList element not found"
        );

        return;
    }


    saleList.innerHTML = "";


    /* EMPTY */

    if (!list.length) {

        if (emptyState) {

            emptyState.style.display =
                "block";

        }

        updateSummary([]);

        return;

    }


    if (emptyState) {

        emptyState.style.display =
            "none";

    }


    /* NEWEST FIRST */

    const sortedSales =
        [...list].sort(
            function (a, b) {

                const dateA =
                    new Date(
                        a.createdAt ||
                        a.saleDate ||
                        a.date ||
                        0
                    );

                const dateB =
                    new Date(
                        b.createdAt ||
                        b.saleDate ||
                        b.date ||
                        0
                    );

                return dateB - dateA;

            }
        );


    sortedSales.forEach(
        function (sale) {

            const card =
                createSaleCard(sale);

            saleList.appendChild(card);

        }
    );


    updateSummary(list);

}


/* =====================================================
   CREATE SALE CARD
   SIMPLE DESIGN

   Invoice
   Customer
   Date
   Total
===================================================== */

function createSaleCard(sale) {

    const card =
        document.createElement("div");


    card.className =
        "sale-card";


    card.dataset.id =
        sale.id;


    const invoice =
        getInvoiceNumber(sale);


    const customer =
        getCustomerName(sale);


    const date =
        getSaleDate(sale);


    const total =
        getSaleTotal(sale);


    const due =
        getSaleDue(sale);


    let statusHTML = "";


    if (due > 0) {

        statusHTML = `

            <span class="sale-status status-due">
                DUE
            </span>

        `;

    }

    else {

        statusHTML = `

            <span class="sale-status status-cash">
                PAID
            </span>

        `;

    }


    card.innerHTML = `

        <div class="sale-card-main">

            <div class="sale-card-left">

                <div class="sale-invoice">

                    ${escapeHTML(invoice)}

                </div>


                <div class="sale-customer">

                    ${escapeHTML(customer)}

                </div>


                <div class="sale-date">

                    ${escapeHTML(date)}

                </div>

            </div>


            <div class="sale-card-right">

                <div class="sale-total">

                    ${formatMoney(total)}

                </div>


                ${statusHTML}

            </div>

        </div>

    `;


    /* CARD CLICK */

    card.addEventListener(
        "click",
        function () {

            openSaleModal(
                sale.id
            );

        }
    );


    return card;

}


/* =====================================================
   GET INVOICE
===================================================== */

function getInvoiceNumber(sale) {

    return (
        sale.invoice ||
        sale.invoiceNo ||
        "INV-" +
        String(
            sale.id || Date.now()
        ).slice(-6)
    );

}


/* =====================================================
   CUSTOMER NAME
===================================================== */

function getCustomerName(sale) {

    if (
        sale.customer &&
        typeof sale.customer === "object"
    ) {

        return (
            sale.customer.name ||
            "Walk-in Customer"
        );

    }


    if (
        typeof sale.customer === "string" &&
        sale.customer.trim()
    ) {

        return sale.customer;

    }


    return "Walk-in Customer";

}


/* =====================================================
   CUSTOMER MOBILE
===================================================== */

function getCustomerMobile(sale) {

    if (
        sale.customer &&
        typeof sale.customer === "object"
    ) {

        return (
            sale.customer.mobile ||
            ""
        );

    }


    return (
        sale.customerMobile ||
        ""
    );

}


/* =====================================================
   CUSTOMER ADDRESS
===================================================== */

function getCustomerAddress(sale) {

    if (
        sale.customer &&
        typeof sale.customer === "object"
    ) {

        return (
            sale.customer.address ||
            ""
        );

    }


    return (
        sale.customerAddress ||
        ""
    );

}


/* =====================================================
   SALE PRODUCT NAMES
   Used by Sale List search so a product can be found
   even when the customer, mobile number or invoice is unknown.
===================================================== */

function getSaleProductNames(sale) {

    const items =
        Array.isArray(sale?.items)
            ? sale.items
            : [];


    return items
        .map(function (item) {

            return (
                item?.productName ||
                item?.name ||
                ""
            );

        })
        .filter(function (name) {

            return String(name).trim();

        });

}


/* =====================================================
   SALE DATE
===================================================== */

function getSaleDate(sale) {

    return (
        sale.saleDate ||
        sale.date ||
        sale.createdAt ||
        "-"
    );

}


/* =====================================================
   SALE TOTAL
===================================================== */

function getSaleTotal(sale) {

    return Number(
        sale.grandTotal ??
        sale.total ??
        sale.totalAmount ??
        0
    ) || 0;

}


/* =====================================================
   SALE SUBTOTAL
===================================================== */

function getSaleSubtotal(sale) {

    return Number(
        sale.subtotal ??
        sale.totalAmount ??
        0
    ) || 0;

}


/* =====================================================
   SALE DISCOUNT
===================================================== */

function getSaleDiscount(sale) {

    return Number(
        sale.discount ??
        0
    ) || 0;

}


/* =====================================================
   SALE PAID
===================================================== */

function getSalePaid(sale) {

    return Number(
        sale.paidAmount ??
        sale.paid ??
        0
    ) || 0;

}


/* =====================================================
   SALE DUE
===================================================== */

function getSaleDue(sale) {

    return Number(
        sale.dueAmount ??
        sale.due ??
        0
    ) || 0;

}


/* =====================================================
   PAYMENT TYPE
===================================================== */

function getPaymentType(sale) {

    const due =
        getSaleDue(sale);


    if (due > 0) {

        return "DUE SALE";

    }


    return (
        sale.paymentType === "due"
            ? "DUE SALE"
            : "CASH SALE"
    );

}


/* =====================================================
   UPDATE SUMMARY
===================================================== */

function updateSummary(list) {

    let totalSales = 0;

    let totalPaid = 0;

    let totalDue = 0;


    list.forEach(
        function (sale) {

            totalSales +=
                getSaleTotal(sale);

            totalPaid +=
                getSalePaid(sale);

            totalDue +=
                getSaleDue(sale);

        }
    );


    const totalSalesAmount =
        document.getElementById(
            "totalSalesAmount"
        );


    if (totalSalesAmount) {

        totalSalesAmount.textContent =
            formatMoney(totalSales);

    }


    const totalPaidElement =
        document.getElementById(
            "totalPaid"
        );


    if (totalPaidElement) {

        totalPaidElement.textContent =
            formatMoney(totalPaid);

    }


    const totalDueElement =
        document.getElementById(
            "totalDue"
        );


    if (totalDueElement) {

        totalDueElement.textContent =
            formatMoney(totalDue);

    }


    const saleCount =
        document.getElementById(
            "saleCount"
        );


    if (saleCount) {

        saleCount.textContent =
            list.length;

    }


    const countText =
        document.getElementById(
            "totalSalesCount"
        );


    if (countText) {

        countText.textContent =
            `${list.length} Transaction${list.length !== 1 ? "s" : ""}`;

    }

}



function setupDateFilter() {
    const from = document.getElementById("salesFromDate");
    const to = document.getElementById("salesToDate");
    document.getElementById("salesApplyDateFilter")?.addEventListener("click", () => {
        if (from?.value && to?.value && from.value > to.value) { alert("From date must be before or equal to To date."); return; }
        const search = document.getElementById("searchInput")?.value || "";
        if (search.trim()) searchSales(search); else renderSales();
    });
    document.getElementById("salesClearDateFilter")?.addEventListener("click", () => {
        if (from) from.value = ""; if (to) to.value = "";
        const search = document.getElementById("searchInput")?.value || "";
        if (search.trim()) searchSales(search); else renderSales();
    });
}

function filterSalesByDate(list) {
    const from = document.getElementById("salesFromDate")?.value || "";
    const to = document.getElementById("salesToDate")?.value || "";
    const summary = document.getElementById("salesDateFilterSummary");
    if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
    return (list || []).filter(sale => {
        const raw = getSaleDate(sale);
        const day = String(raw || "").slice(0, 10);
        return (!from || (day && day >= from)) && (!to || (day && day <= to));
    });
}

/* =====================================================
   SEARCH
===================================================== */

function setupSearch() {

    const searchButton =
        document.getElementById(
            "searchButton"
        );


    const searchContainer =
        document.getElementById(
            "searchContainer"
        );


    const searchInput =
        document.getElementById(
            "searchInput"
        );


    const closeSearch =
        document.getElementById(
            "closeSearch"
        );


    if (searchButton) {

        searchButton.addEventListener(
            "click",
            function () {

                if (searchContainer) {

                    searchContainer.classList.add(
                        "active"
                    );

                }


                if (searchInput) {

                    searchInput.focus();

                }

            }
        );

    }


    if (closeSearch) {

        closeSearch.addEventListener(
            "click",
            function () {

                if (searchInput) {

                    searchInput.value = "";

                }


                if (searchContainer) {

                    searchContainer.classList.remove(
                        "active"
                    );

                }


                renderSales();

            }
        );

    }


    if (searchInput) {

        searchInput.addEventListener(
            "input",
            function () {

                searchSales(
                    searchInput.value
                );

            }
        );

    }

}


/* =====================================================
   SEARCH SALES
===================================================== */

function searchSales(keyword) {

    const text =
        String(keyword || "")
            .trim()
            .toLowerCase();


    if (!text) {

        renderSales();

        return;

    }


    const filtered =
        sales.filter(
            function (sale) {

                const invoice =
                    getInvoiceNumber(sale)
                        .toLowerCase();


                const customer =
                    getCustomerName(sale)
                        .toLowerCase();


                const mobile =
                    getCustomerMobile(sale)
                        .toLowerCase();


                const date =
                    getSaleDate(sale)
                        .toLowerCase();


                const product =
                    getSaleProductNames(sale)
                        .join(" ")
                        .toLowerCase();


                return (
                    invoice.includes(text) ||
                    customer.includes(text) ||
                    mobile.includes(text) ||
                    date.includes(text) ||
                    product.includes(text)
                );

            }
        );


    renderSales(filtered);

}


/* =====================================================
   MODAL SETUP
===================================================== */

function setupModal() {

    const modal =
        document.getElementById(
            "saleModal"
        );


    const modalClose =
        document.getElementById(
            "modalClose"
        );


    const closeButton =
        document.getElementById(
            "closeSaleButton"
        );


    const deleteButton =
        document.getElementById(
            "deleteSaleButton"
        );


    const editButton =
        document.getElementById(
            "editSaleButton"
        );


    const invoiceButton =
        document.getElementById(
            "invoiceButton"
        );


    if (modalClose) {

        modalClose.addEventListener(
            "click",
            closeSaleModal
        );

    }


    if (closeButton) {

        closeButton.addEventListener(
            "click",
            closeSaleModal
        );

    }


    if (deleteButton) {

        deleteButton.addEventListener(
            "click",
            deleteSale
        );

    }


    if (editButton) {

        editButton.addEventListener(
            "click",
            editSale
        );

    }


    if (invoiceButton) {

        invoiceButton.addEventListener(
            "click",
            generateInvoice
        );

    }


    if (modal) {

        modal.addEventListener(
            "click",
            function (event) {

                if (
                    event.target === modal
                ) {

                    closeSaleModal();

                }

            }
        );

    }


    document.addEventListener(
        "keydown",
        function (event) {

            if (
                event.key === "Escape"
            ) {

                closeSaleModal();

            }

        }
    );

}


/* =====================================================
   OPEN SALE DETAILS
===================================================== */

function openSaleModal(id) {

    const sale =
        sales.find(
            function (item) {

                return String(item.id) ===
                    String(id);

            }
        );


    if (!sale) {

        alert(
            "Sale details not found."
        );

        return;

    }


    selectedSaleId =
        sale.id;


    /* INVOICE */

    setText(
        "modalInvoice",
        getInvoiceNumber(sale)
    );


    setText(
        "modalInvoiceInfo",
        getInvoiceNumber(sale)
    );


    /* DATE */

    setText(
        "modalDate",
        formatDate(
            getSaleDate(sale)
        )
    );


    /* CUSTOMER */

    setText(
        "modalCustomer",
        getCustomerName(sale)
    );


    /* PAYMENT */

    setText(
        "modalPayment",
        getPaymentType(sale)
    );


    /* STATUS */

    const statusElement =
        document.getElementById(
            "modalStatus"
        );


    if (statusElement) {

        const due =
            getSaleDue(sale);


        if (due > 0) {

            statusElement.textContent =
                "DUE SALE";


            statusElement.classList.add(
                "due"
            );

            statusElement.classList.remove(
                "cash"
            );

        }

        else {

            statusElement.textContent =
                "CASH SALE";


            statusElement.classList.add(
                "cash"
            );

            statusElement.classList.remove(
                "due"
            );

        }

    }


    /* PAYMENT SUMMARY */

    setText(
        "modalSubtotal",
        formatMoney(
            getSaleSubtotal(sale)
        )
    );


    setText(
        "modalDiscount",
        formatMoney(
            getSaleDiscount(sale)
        )
    );


    setText(
        "modalTotal",
        formatMoney(
            getSaleTotal(sale)
        )
    );


    setText(
        "modalPaid",
        formatMoney(
            getSalePaid(sale)
        )
    );


    setText(
        "modalDue",
        formatMoney(
            getSaleDue(sale)
        )
    );


    /* ITEMS */

    renderModalItems(
        Array.isArray(sale.items)
            ? sale.items
            : []
    );


    /* SHOW MODAL */

    const modal =
        document.getElementById(
            "saleModal"
        );


    if (modal) {

        modal.classList.add(
            "active"
        );

    }


    document.body.style.overflow =
        "hidden";

}


/* =====================================================
   SALE ITEM DESIGN

   Name | Qty | Selling Price | Amount

   NO SERIAL
   NO BUYING PRICE
===================================================== */

function renderModalItems(items) {

    const container =
    document.getElementById(
        "modalSaleItems"
    );


    const itemCount =
        document.getElementById(
            "modalItemCount"
        );


    if (!container) {

        return;

    }


    container.innerHTML = "";


    if (itemCount) {

        const totalQty =
            items.reduce(
                function (sum, item) {

                    return sum +
                        (
                            Number(
                                item.quantity ??
                                item.qty ??
                                0
                            ) || 0
                        );

                },
                0
            );


        itemCount.textContent =
            `${totalQty} Item${totalQty !== 1 ? "s" : ""}`;

    }


    if (!items.length) {

        container.innerHTML = `

            <div class="sale-item-empty">

                <span class="material-icons">
                    inventory_2
                </span>

                <p>
                    No sale items found
                </p>

            </div>

        `;

        return;

    }


    items.forEach(
        function (item) {

            const name =
                item.productName ||
                item.name ||
                "Unknown Product";


            const qty =
                Number(
                    item.quantity ??
                    item.qty ??
                    0
                ) || 0;


            const price =
                Number(
                    item.sellingPrice ??
                    item.price ??
                    0
                ) || 0;


            const amount =
                qty * price;


            const row =
                document.createElement(
                    "div"
                );


            row.className =
                "sale-detail-item";


            row.innerHTML = `

                <div class="sale-detail-product">

                    <div class="sale-detail-name">

                        ${escapeHTML(name)}

                    </div>

                </div>


                <div class="sale-detail-qty">

                    <span class="mobile-label">
                        Qty
                    </span>

                    <strong>
                        ${qty}
                    </strong>

                </div>


                <div class="sale-detail-price">

                    <span class="mobile-label">
                        Price
                    </span>

                    <strong>
                        ${formatMoney(price)}
                    </strong>

                </div>


                <div class="sale-detail-amount">

                    <span class="mobile-label">
                        Amount
                    </span>

                    <strong>
                        ${formatMoney(amount)}
                    </strong>

                </div>

            `;


            container.appendChild(
                row
            );

        }
    );

}


/* =====================================================
   CLOSE MODAL
===================================================== */

function closeSaleModal() {

    const modal =
        document.getElementById(
            "saleModal"
        );


    if (modal) {

        modal.classList.remove(
            "active"
        );

    }


    selectedSaleId =
        null;


    document.body.style.overflow =
        "";

}


/* =====================================================
   EDIT SALE
===================================================== */

function editSale() {

    if (
        selectedSaleId === null
    ) {

        return;

    }


    const sale =
        sales.find(
            function (item) {

                return String(item.id) ===
                    String(selectedSaleId);

            }
        );


    if (!sale) {

        alert(
            "Sale not found."
        );

        return;

    }


    /*
       sale.html will receive
       the existing sale ID.
    */

    window.location.href =
        `sale.html?edit=${encodeURIComponent(
            sale.id
        )}`;

}


/* =====================================================
   DELETE SALE
===================================================== */

function deleteSale() {

    if (
        selectedSaleId === null
    ) {

        return;

    }


    const sale =
        sales.find(
            function (item) {

                return String(item.id) ===
                    String(selectedSaleId);

            }
        );


    if (!sale) {

        return;

    }


    const confirmed =
        window.confirm(
            `Delete ${getInvoiceNumber(sale)}?\n\nThis sale will be permanently deleted.`
        );


    if (!confirmed) {

        return;

    }


    sales =
        sales.filter(
            function (item) {

                return String(item.id) !==
                    String(selectedSaleId);

            }
        );


    saveSales();

    closeSaleModal();

    renderSales();

}








/* =====================================================
   INVOICE GENERATOR
===================================================== */

function generateInvoice() {
    
    if (selectedSaleId === null) {
        return;
    }
    
    const sale =
        sales.find(function(item) {
            
            return String(item.id) ===
                String(selectedSaleId);
            
        });
    
    
    if (!sale) {
        
        alert("Sale not found.");
        
        return;
        
    }
    
    
    window.location.href =
        "invoice.html?id=" +
        encodeURIComponent(sale.id);
    
}











/* =====================================================
   FORMAT MONEY
===================================================== */

function formatMoney(amount) {

    const value =
        Number(amount) || 0;


    return (
        "৳" +
        value.toLocaleString(
            "en-BD",
            {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }
        )
    );

}


/* =====================================================
   FORMAT DATE
===================================================== */

function formatDate(dateValue) {

    if (!dateValue) {

        return "-";

    }


    /*
       YYYY-MM-DD হলে timezone
       problem এড়ানোর জন্য সরাসরি format
    */

    const stringValue =
        String(dateValue);


    if (
        /^\d{4}-\d{2}-\d{2}$/
            .test(stringValue)
    ) {

        const parts =
            stringValue.split("-");


        return (
            parts[2] +
            "-" +
            parts[1] +
            "-" +
            parts[0]
        );

    }


    const date =
        new Date(dateValue);


    if (
        Number.isNaN(
            date.getTime()
        )
    ) {

        return stringValue;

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
   SET TEXT
===================================================== */

function setText(id, value) {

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

function escapeHTML(value) {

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
   END
===================================================== */