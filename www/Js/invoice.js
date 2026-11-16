/* =====================================================
   JR POS
   INVOICE.JS
   FINAL CONNECTED VERSION

   CONNECTED WITH:
   - sale-list.html
   - sales-list.js
   - invoice.html
   - jrSales
   - Business Settings
   - Invoice Settings
===================================================== */

"use strict";


/* =====================================================
   STORAGE KEYS
===================================================== */

const SALES_KEY =
    "jrSales";

const SHOP_SETTINGS_KEY =
    "jrShopSettings";

const INVOICE_SETTINGS_KEY =
    "jrInvoiceSettings";


/* =====================================================
   ELEMENTS
===================================================== */

const invoiceShopLogo =
    document.getElementById(
        "invoiceShopLogo"
    );

const invoiceShopName =
    document.getElementById(
        "invoiceShopName"
    );

const invoiceShopPhone =
    document.getElementById(
        "invoiceShopPhone"
    );

const invoiceShopAddress =
    document.getElementById(
        "invoiceShopAddress"
    );

const invoiceNumber =
    document.getElementById(
        "invoiceNumber"
    );

const invoiceDate =
    document.getElementById(
        "invoiceDate"
    );

const customerName =
    document.getElementById(
        "customerName"
    );

const customerPhone =
    document.getElementById(
        "customerPhone"
    );

const customerPhoneRow =
    document.getElementById(
        "customerPhoneRow"
    );

const invoiceItems =
    document.getElementById(
        "invoiceItems"
    );

const invoiceSubtotal =
    document.getElementById(
        "invoiceSubtotal"
    );

const invoiceDiscount =
    document.getElementById(
        "invoiceDiscount"
    );

const invoiceGrandTotal =
    document.getElementById(
        "invoiceGrandTotal"
    );

const invoicePaid =
    document.getElementById(
        "invoicePaid"
    );

const invoiceDue =
    document.getElementById(
        "invoiceDue"
    );

const invoicePaymentStatus =
    document.getElementById(
        "invoicePaymentStatus"
    );

const invoiceFooterMessage =
    document.getElementById(
        "invoiceFooterMessage"
    );

const printInvoiceBtn =
    document.getElementById(
        "printInvoiceBtn"
    );


/* =====================================================
   STORAGE HELPER
===================================================== */

function getStorageData(
    key,
    fallback = {}
) {

    try {

        const saved =
            localStorage.getItem(key);


        if (!saved) {

            return fallback;

        }


        const data =
            JSON.parse(saved);


        return data;

    }

    catch (error) {

        console.error(
            "JR POS Storage Error:",
            error
        );

        return fallback;

    }

}


/* =====================================================
   GET SALE ID FROM URL
===================================================== */

function getSaleIdFromURL() {

    const params =
        new URLSearchParams(
            window.location.search
        );


    return (
        params.get("id") ||
        params.get("saleId")
    );

}


/* =====================================================
   GET CURRENT SALE
===================================================== */

function getCurrentSale() {

    const sales =
        getStorageData(
            SALES_KEY,
            []
        );


    if (
        !Array.isArray(sales) ||
        sales.length === 0
    ) {

        return null;

    }


    const saleId =
        getSaleIdFromURL();


    /*
       URL ID থাকলে
       সেই Sale খুঁজবে
    */

    if (saleId) {

        const found =
            sales.find(
                function (sale) {

                    return String(
                        sale.id ??
                        sale.saleId ??
                        sale.invoiceId
                    ) ===
                    String(saleId);

                }
            );


        if (found) {

            return found;

        }

    }


    /*
       ID না থাকলে
       latest sale ব্যবহার করবে
    */

    return sales[
        sales.length - 1
    ];

}


/* =====================================================
   MONEY FORMAT
===================================================== */

function money(value) {

    const number =
        Number(value) || 0;


    return (
        "৳" +
        number.toLocaleString(
            "en-BD",
            {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }
        )
    );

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
   SET TEXT
===================================================== */

function setText(
    element,
    value
) {

    if (element) {

        element.textContent =
            value;

    }

}


/* =====================================================
   GET INVOICE NUMBER
===================================================== */

function getInvoiceNumber(sale) {

    return (
        sale.invoice ||
        sale.invoiceNo ||
        sale.invoiceNumber ||
        sale.ivn ||
        (
            "INV-" +
            String(
                sale.id ||
                Date.now()
            ).slice(-6)
        )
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
            sale.customer.customerName ||
            "Walk-in Customer"
        );

    }


    return (
        sale.customerName ||
        (
            typeof sale.customer === "string"
                ? sale.customer
                : ""
        ) ||
        "Walk-in Customer"
    );

}


/* =====================================================
   CUSTOMER PHONE
===================================================== */

function getCustomerPhone(sale) {

    if (
        sale.customer &&
        typeof sale.customer === "object"
    ) {

        return (
            sale.customer.mobile ||
            sale.customer.phone ||
            ""
        );

    }


    return (
        sale.customerPhone ||
        sale.customerMobile ||
        sale.phone ||
        ""
    );

}


/* =====================================================
   SALE DATE
===================================================== */

function getSaleDate(sale) {

    return (
        sale.saleDate ||
        sale.date ||
        sale.createdAt ||
        ""
    );

}


/* =====================================================
   FORMAT DATE
===================================================== */

function formatDate(value) {

    if (!value) {

        return "-";

    }


    const stringValue =
        String(value);


    /*
       YYYY-MM-DD
    */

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
        new Date(value);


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
   GET SALE ITEMS
===================================================== */

function getSaleItems(sale) {

    const items =
        sale.items ||
        sale.cart ||
        sale.products ||
        [];


    return Array.isArray(items)
        ? items
        : [];

}


/* =====================================================
   ITEM NAME
===================================================== */

function getItemName(item) {

    return (
        item.productName ||
        item.name ||
        item.product ||
        item.title ||
        "Product"
    );

}


/* =====================================================
   ITEM QUANTITY
===================================================== */

function getItemQuantity(item) {

    return Number(
        item.quantity ??
        item.qty ??
        0
    ) || 0;

}


/* =====================================================
   ITEM SELLING PRICE

   IMPORTANT:
   Buying Price is NOT used.
===================================================== */

function getItemPrice(item) {

    return Number(
        item.sellingPrice ??
        item.salePrice ??
        item.price ??
        0
    ) || 0;

}


/* =====================================================
   CALCULATE SUBTOTAL
===================================================== */

function calculateSubtotal(items) {

    return items.reduce(
        function (
            total,
            item
        ) {

            const quantity =
                getItemQuantity(item);


            const price =
                getItemPrice(item);


            return total +
                (
                    quantity *
                    price
                );

        },
        0
    );

}


/* =====================================================
   GET SUBTOTAL
===================================================== */

function getSubtotal(
    sale,
    items
) {

    const calculated =
        calculateSubtotal(items);


    return Number(
        sale.subtotal ??
        sale.subTotal ??
        calculated
    ) || 0;

}


/* =====================================================
   GET DISCOUNT
===================================================== */

function getDiscount(sale) {

    return Number(
        sale.discount ??
        sale.discountAmount ??
        0
    ) || 0;

}


/* =====================================================
   GET GRAND TOTAL
===================================================== */

function getGrandTotal(
    sale,
    subtotal,
    discount
) {

    const calculated =
        Math.max(
            0,
            subtotal - discount
        );


    return Number(
        sale.grandTotal ??
        sale.total ??
        sale.totalAmount ??
        calculated
    ) || 0;

}


/* =====================================================
   GET PAID
===================================================== */

function getPaid(sale) {

    return Number(
        sale.paidAmount ??
        sale.paid ??
        sale.paymentAmount ??
        0
    ) || 0;

}


/* =====================================================
   GET DUE

   If stored due exists, use it.
   Otherwise calculate:
   Total - Paid
===================================================== */

function getDue(
    sale,
    total,
    paid
) {

    const storedDue =
        sale.dueAmount ??
        sale.due;


    if (
        storedDue !== undefined &&
        storedDue !== null
    ) {

        return Math.max(
            0,
            Number(storedDue) || 0
        );

    }


    return Math.max(
        0,
        total - paid
    );

}


/* =====================================================
   PAYMENT TYPE
===================================================== */

function getPaymentType(
    sale,
    due
) {

    if (due > 0) {

        return "DUE";

    }


    const type =
        String(
            sale.paymentType ||
            sale.payment ||
            "cash"
        )
        .toLowerCase();


    if (
        type === "due"
    ) {

        return "DUE";

    }


    return "CASH";

}


/* =====================================================
   LOAD SHOP SETTINGS
===================================================== */
function loadShopSettings() {

    const settings =
        getStorageData(
            SHOP_SETTINGS_KEY,
            {}
        );


    /* =========================
       SHOP NAME
    ========================== */

    setText(
        invoiceShopName,
        settings.shopName ||
        settings.businessName ||
        "JR POS"
    );


    /* =========================
       PHONE
    ========================== */

    setText(
        invoiceShopPhone,
        settings.shopPhone ||
        settings.phone ||
        settings.mobile ||
        settings.contact ||
        "-"
    );


    /* =========================
       ADDRESS
    ========================== */

    setText(
        invoiceShopAddress,
        settings.shopAddress ||
        settings.address ||
        "-"
    );


    /* =========================
       DYNAMIC LOGO
    ========================== */

    if (invoiceShopLogo) {

        invoiceShopLogo.src =
            settings.shopLogo ||
            "../Assets/logo.png";


        invoiceShopLogo.onerror =
            function () {

                this.onerror = null;

                this.src =
                    "../Assets/logo.png";

            };

    }

}





/* =====================================================
   LOAD INVOICE SETTINGS
===================================================== */

function loadInvoiceSettings() {

    const settings =
        getStorageData(
            INVOICE_SETTINGS_KEY,
            {}
        );


    setText(
        invoiceFooterMessage,
        settings.footerMessage ||
        settings.footer ||
        "Thank you for shopping with us."
    );

}


/* =====================================================
   RENDER ITEMS
===================================================== */

function renderItems(items) {

    if (!invoiceItems) {

        return;

    }


    invoiceItems.innerHTML =
        "";


    if (!items.length) {

        invoiceItems.innerHTML = `

            <tr>

                <td
                    colspan="5"
                    style="text-align:center;"
                >
                    No sale items found
                </td>

            </tr>

        `;

        return;

    }


    items.forEach(
        function (
            item,
            index
        ) {

            const name =
                getItemName(item);


            const quantity =
                getItemQuantity(item);


            const price =
                getItemPrice(item);


            const total =
                quantity *
                price;


            const row =
                document.createElement(
                    "tr"
                );


            row.innerHTML = `

                <td>
                    ${index + 1}
                </td>

                <td>
                    ${escapeHTML(name)}
                </td>

                <td>
                    ${quantity}
                </td>

                <td>
                    ${money(price)}
                </td>

                <td>
                    ${money(total)}
                </td>

            `;


            invoiceItems.appendChild(
                row
            );

        }
    );

}


/* =====================================================
   UPDATE PAYMENT STATUS
===================================================== */

function updatePaymentStatus(
    total,
    paid,
    due
) {

    if (!invoicePaymentStatus) {

        return;

    }


    /*
       Reset classes
    */

    invoicePaymentStatus.classList.remove(
        "status-paid",
        "status-due",
        "status-partial"
    );


    /*
       Fully Paid
    */

    if (
        total > 0 &&
        due <= 0
    ) {

        invoicePaymentStatus.textContent =
            "PAID";


        invoicePaymentStatus.classList.add(
            "status-paid"
        );


        return;

    }


    /*
       Partial
    */

    if (
        paid > 0 &&
        due > 0
    ) {

        invoicePaymentStatus.textContent =
            "PARTIAL";


        invoicePaymentStatus.classList.add(
            "status-partial"
        );


        return;

    }


    /*
       Full Due
    */

    if (
        due > 0
    ) {

        invoicePaymentStatus.textContent =
            "DUE";


        invoicePaymentStatus.classList.add(
            "status-due"
        );


        return;

    }


    /*
       Default
    */

    invoicePaymentStatus.textContent =
        "PAID";


    invoicePaymentStatus.classList.add(
        "status-paid"
    );

}


/* =====================================================
   LOAD SALE INTO INVOICE
===================================================== */

function loadSaleIntoInvoice() {

    const sale =
        getCurrentSale();


    if (!sale) {

        setText(
            invoiceNumber,
            "-"
        );


        setText(
            invoiceDate,
            "-"
        );


        setText(
            customerName,
            "Walk-in Customer"
        );


        setText(
            customerPhone,
            "-"
        );


        if (invoiceItems) {

            invoiceItems.innerHTML = `

                <tr>

                    <td
                        colspan="5"
                        style="text-align:center;"
                    >
                        No sale data found
                    </td>

                </tr>

            `;

        }


        return;

    }


    /* =================================================
       CUSTOMER
    ================================================== */

    setText(
        customerName,
        getCustomerName(sale)
    );


    const phone =
        getCustomerPhone(sale);


    setText(
        customerPhone,
        phone || "-"
    );


    if (customerPhoneRow) {

        customerPhoneRow.style.display =
            phone
                ? ""
                : "none";

    }


    /* =================================================
       INVOICE
    ================================================== */

    setText(
        invoiceNumber,
        getInvoiceNumber(sale)
    );


    /* =================================================
       DATE
    ================================================== */

    setText(
        invoiceDate,
        formatDate(
            getSaleDate(sale)
        )
    );


    /* =================================================
       ITEMS
    ================================================== */

    const items =
        getSaleItems(sale);


    renderItems(items);


    /* =================================================
       CALCULATIONS
    ================================================== */

    const subtotal =
        getSubtotal(
            sale,
            items
        );


    const discount =
        getDiscount(sale);


    const grandTotal =
        getGrandTotal(
            sale,
            subtotal,
            discount
        );


    const paid =
        getPaid(sale);


    const due =
        getDue(
            sale,
            grandTotal,
            paid
        );


    /* =================================================
       SHOW TOTALS
    ================================================== */

    setText(
        invoiceSubtotal,
        money(subtotal)
    );


    setText(
        invoiceDiscount,
        money(discount)
    );


    setText(
        invoiceGrandTotal,
        money(grandTotal)
    );


    setText(
        invoicePaid,
        money(paid)
    );


    setText(
        invoiceDue,
        money(due)
    );


    /* =================================================
       PAYMENT STATUS
    ================================================== */

    updatePaymentStatus(
        grandTotal,
        paid,
        due
    );


    /*
       Browser title
    */

    document.title =
        getInvoiceNumber(sale) +
        " - JR POS";

}


/* =====================================================
   PRINT
===================================================== */

function printInvoice() {

    window.print();

}


if (
    printInvoiceBtn
) {

    printInvoiceBtn.addEventListener(
        "click",
        printInvoice
    );

}


/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    function () {

        loadShopSettings();

        loadInvoiceSettings();

        loadSaleIntoInvoice();

    }
);