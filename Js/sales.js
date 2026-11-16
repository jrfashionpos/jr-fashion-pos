/* =====================================================
   JR FASHION POS
   SALE.JS
   CLEAN FINAL VERSION

   CART DISPLAY:
   Product Name
   Quantity
   Serial Code
   Selling Price
   Item Total

   IMPORTANT:
   Serial Code is ONLY a display label.
   Actual numeric field = buyingPrice; user enters buyingCode

   BUYING VALUE:
   No ৳ symbol

   SELLING VALUE:
   ৳ symbol included

   PROFIT:
   Not shown in cart.
   Saved for Dashboard / Report.

   PROFIT FORMULA:
   (Selling Price - Buying Price) × Quantity
   - Discount

   INVOICE:
   Connected with Invoice Settings
===================================================== */

"use strict";


/* =====================================================
   BUYING PRICE CODE SYSTEM
   R/r = 2/1
   A/a = 4/3
   S/s = 6/5
   E/e = 8/7
   L/l = 0/9

   The code is used only in the Buying Price field.
   Sales/profit calculations continue to use the decoded
   numeric buyingPrice internally.
===================================================== */

const BUYING_CODE_VALUES = Object.freeze({
    R: 2, r: 1,
    A: 4, a: 3,
    S: 6, s: 5,
    E: 8, e: 7,
    L: 0, l: 9
});

function decodeBuyingPriceCode(code) {
    const value = String(code ?? '').trim();
    if (!value || !/^[RrAaSsEeLl]+$/.test(value)) return null;
    const digits = [...value].map(ch => BUYING_CODE_VALUES[ch]).join('');
    const number = Number(digits);
    return Number.isSafeInteger(number) ? number : null;
}

function encodeBuyingPriceCode(value) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) return '';
    const digitMap = {
        '0': 'L', '1': 'r', '2': 'R', '3': 'a', '4': 'A',
        '5': 's', '6': 'S', '7': 'e', '8': 'E', '9': 'l'
    };
    return String(number).split('').map(d => digitMap[d]).join('');
}

function normalizeCartBuyingCodes(items) {
    return (Array.isArray(items) ? items : []).map(item => ({
        ...item,
        buyingCode: item?.buyingCode || encodeBuyingPriceCode(item?.buyingPrice)
    }));
}


/* =====================================================
   GLOBAL
===================================================== */

let cart = [];

let paymentType = "cash";

let editingIndex = -1;

let editingSaleId = null;


/* =====================================================
   STORAGE KEYS
===================================================== */

const SALES_KEY =
    "jrSales";

const CART_KEY =
    "jrSaleCart";

const SELECTED_CUSTOMER_KEY =
    "selectedSaleCustomer";

const CUSTOMERS_KEY =
    "jrCustomers";

const INVOICE_SETTINGS_KEY =
    "jrInvoiceSettings";


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {

        /*
         * First check Edit Sale
         */
        loadEditSale();


        /*
         * New Sale
         *
         * IMPORTANT:
         * Old temporary cart will NOT load.
         */
        if (editingSaleId === null) {

            loadSelectedSaleCustomer();

            setDefaultDate();

            selectPayment(
                "cash"
            );

        }


        setupEvents();
        setupProductPicker();
        setupCustomerPicker();

        renderCart();

        calculateTotals();

    }
);


/* =====================================================
   DEFAULT DATE
===================================================== */

function setDefaultDate() {

    const input =
        document.getElementById(
            "saleDate"
        );


    if (!input) {

        return;

    }


    if (input.value) {

        return;

    }


    const today =
        new Date();


    const year =
        today.getFullYear();


    const month =
        String(
            today.getMonth() + 1
        ).padStart(
            2,
            "0"
        );


    const day =
        String(
            today.getDate()
        ).padStart(
            2,
            "0"
        );


    input.value =
        `${year}-${month}-${day}`;

}


/* =====================================================
   EVENTS
===================================================== */

function setupEvents() {

    const discount =
        document.getElementById(
            "discount"
        );


    const paidAmount =
        document.getElementById(
            "paidAmount"
        );


    discount?.addEventListener(
        "input",
        calculateTotals
    );


    paidAmount?.addEventListener(
        "input",
        calculateTotals
    );

}


/* =====================================================
   EXISTING PRODUCT PICKER
   Shows products used in previous sales while typing.
   Selecting a previous product restores its last-used
   buying code and selling price. This is read-only and
   never changes/deletes existing sale data.
===================================================== */
let saleProductHistory = [];
let productPickerSelected = false;

function setupProductPicker() {
    const input = document.getElementById("productName");
    const suggestions = document.getElementById("productSuggestions");
    if (!input || !suggestions) return;

    refreshSaleProductHistory();

    const refresh = () => {
        const query = String(input.value || "").trim().toLowerCase();
        const matches = saleProductHistory
            .filter(item => !query || item.name.toLowerCase().includes(query))
            .slice(0, 10);
        renderProductSuggestions(matches, Boolean(query));
    };

    input.addEventListener("input", () => {
        productPickerSelected = false;
        window.__saleProductId = "";
        refresh();
    });

    input.addEventListener("focus", refresh);

    input.addEventListener("keydown", event => {
        if (event.key === "Escape") hideProductSuggestions();
        if (event.key === "Enter") {
            const query = String(input.value || "").trim().toLowerCase();
            const matches = saleProductHistory.filter(item => item.name.toLowerCase() === query);
            if (matches.length === 1) {
                event.preventDefault();
                selectSaleProduct(matches[0]);
            }
        }
    });

    document.addEventListener("click", event => {
        if (!event.target.closest(".product-picker")) hideProductSuggestions();
    });
}

function refreshSaleProductHistory() {
    const sales = getSales();
    const latestByName = new Map();

    sales.forEach(sale => {
        const items = Array.isArray(sale?.items) ? sale.items : [];
        items.forEach(item => {
            const name = String(item?.productName || item?.name || "").trim();
            if (!name) return;
            const key = name.toLowerCase();
            const current = latestByName.get(key);
            const candidate = {
                name,
                buyingPrice: Number(item?.buyingPrice ?? 0),
                buyingCode: String(item?.buyingCode || encodeBuyingPriceCode(item?.buyingPrice) || ""),
                sellingPrice: Number(item?.sellingPrice ?? item?.price ?? 0),
                lastUsed: String(sale?.createdAt || sale?.timestamp || sale?.date || sale?.saleDate || "")
            };
            if (!current || candidate.lastUsed >= current.lastUsed) latestByName.set(key, candidate);
        });
    });

    saleProductHistory = Array.from(latestByName.values())
        .sort((a, b) => String(b.lastUsed).localeCompare(String(a.lastUsed)));

    if (window.JRProducts && typeof window.JRProducts.mergeIntoHistory === "function") {
        saleProductHistory = window.JRProducts.mergeIntoHistory(saleProductHistory);
    }
}

function renderProductSuggestions(matches, hasQuery) {
    const box = document.getElementById("productSuggestions");
    if (!box) return;

    box.innerHTML = "";

    if (!matches.length) {
        if (hasQuery) {
            box.innerHTML = '<div class="product-suggestion-empty">এই নামে কোনো পুরাতন প্রোডাক্ট পাওয়া যায়নি। নতুন প্রোডাক্ট হলে তথ্য লিখুন।</div>';
            box.hidden = false;
        } else {
            hideProductSuggestions();
        }
        return;
    }

    matches.forEach(product => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "product-suggestion";
        button.setAttribute("role", "option");

        const price = Number.isFinite(product.sellingPrice) ? product.sellingPrice : 0;
        const code = product.buyingCode || "";
        button.innerHTML = `
            <span class="product-suggestion-name">${escapeHTML(product.name)}</span>
            <span class="product-suggestion-meta">৳${price.toFixed(2)}${code ? " • " + escapeHTML(code) : ""}${product.productId && Number.isFinite(Number(product.stock)) ? " • Stock " + (Math.round(Number(product.stock) * 100) / 100) : ""}</span>
        `;
        button.addEventListener("click", () => selectSaleProduct(product));
        box.appendChild(button);
    });

    box.hidden = false;
}

function selectSaleProduct(product) {
    if (!product) return;

    const nameInput = document.getElementById("productName");
    const buyingCodeInput = document.getElementById("buyingPrice");
    const sellingPriceInput = document.getElementById("sellingPrice");

    if (nameInput) nameInput.value = product.name || "";
    if (buyingCodeInput) buyingCodeInput.value = product.buyingCode || encodeBuyingPriceCode(product.buyingPrice) || "";
    if (sellingPriceInput) sellingPriceInput.value = Number.isFinite(product.sellingPrice) ? product.sellingPrice : 0;

    productPickerSelected = true;
    window.__saleProductId = product.productId || "";
    hideProductSuggestions();
    document.getElementById("quantity")?.focus();
}

function hideProductSuggestions() {
    const box = document.getElementById("productSuggestions");
    if (box) {
        box.hidden = true;
        box.innerHTML = "";
    }
}

/* =====================================================
   EXISTING CUSTOMER PICKER
===================================================== */

let saleCustomerList = [];
let customerPickerSelected = false;

function setupCustomerPicker() {

    const lookup =
        document.getElementById("customerLookup");

    const suggestions =
        document.getElementById("customerSuggestions");

    if (!lookup || !suggestions) return;

    saleCustomerList = JRDueCore
        ? JRDueCore.getCustomers()
        : [];

    const refresh = () => {
        const query = String(lookup.value || "").trim().toLowerCase();

        if (!query) {
            hideCustomerSuggestions();
            return;
        }

        const matches = saleCustomerList.filter(customer => {
            const name = String(customer.name || "").toLowerCase();
            const phone = String(customer.mobile || customer.phone || "").toLowerCase();
            return name.includes(query) || phone.includes(query);
        }).slice(0, 10);

        renderCustomerSuggestions(matches);
    };

    lookup.addEventListener("input", () => {
        customerPickerSelected = false;
        window.selectedSaleCustomerId = null;
        refresh();
    });

    lookup.addEventListener("focus", refresh);

    lookup.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            const query = String(lookup.value || "").trim().toLowerCase();
            const matches = saleCustomerList.filter(customer => {
                const name = String(customer.name || "").toLowerCase();
                const phone = String(customer.mobile || customer.phone || "").toLowerCase();
                return name === query || phone === query;
            });

            if (matches.length === 1) {
                event.preventDefault();
                selectSaleCustomer(matches[0]);
            }
        }

        if (event.key === "Escape") hideCustomerSuggestions();
    });

    document.addEventListener("click", event => {
        if (!event.target.closest(".customer-picker")) {
            hideCustomerSuggestions();
        }
    });
}

function renderCustomerSuggestions(matches) {

    const box =
        document.getElementById("customerSuggestions");

    if (!box) return;

    box.innerHTML = "";

    if (!matches.length) {
        box.innerHTML =
            '<div class="customer-suggestion-empty">কোনো পুরাতন কাস্টমার পাওয়া যায়নি। নতুন কাস্টমার হলে নিচের তথ্য লিখুন।</div>';
        box.hidden = false;
        return;
    }

    matches.forEach(customer => {

        const button =
            document.createElement("button");

        button.type = "button";
        button.className = "customer-suggestion";
        button.setAttribute("role", "option");

        const name =
            String(customer.name || "Unnamed Customer");

        const phone =
            String(customer.mobile || customer.phone || "");

        button.innerHTML = `
            <span class="customer-suggestion-name">${escapeHTML(name)}</span>
            <span class="customer-suggestion-meta">${escapeHTML(phone || "No mobile")}</span>
        `;

        button.addEventListener("click", () => {
            selectSaleCustomer(customer);
        });

        box.appendChild(button);
    });

    box.hidden = false;
}

function selectSaleCustomer(customer) {

    if (!customer) return;

    customerPickerSelected = true;

    window.selectedSaleCustomerId =
        customer.id || null;

    const lookup =
        document.getElementById("customerLookup");

    const nameInput =
        document.getElementById("customerName");

    const mobileInput =
        document.getElementById("customerMobile");

    const addressInput =
        document.getElementById("customerAddress");

    if (lookup) {
        lookup.value =
            `${customer.name || ""}${customer.mobile || customer.phone ? " — " + (customer.mobile || customer.phone) : ""}`;
    }

    if (nameInput) {
        nameInput.value = customer.name || "";
    }

    if (mobileInput) {
        mobileInput.value =
            customer.mobile ||
            customer.phone ||
            "";
    }

    if (addressInput) {
        addressInput.value =
            customer.address || "";
    }

    hideCustomerSuggestions();
}

function hideCustomerSuggestions() {

    const box =
        document.getElementById("customerSuggestions");

    if (box) {
        box.hidden = true;
        box.innerHTML = "";
    }
}

function refreshSaleCustomerList() {
    saleCustomerList =
        JRDueCore
            ? JRDueCore.getCustomers()
            : [];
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
                ) || "[]"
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
   SAVE SALES
===================================================== */

function saveSales(
    sales
) {

    const salesJson = JSON.stringify(sales);

    localStorage.setItem(
        SALES_KEY,
        salesJson
    );

    // Explicit Cloud push for Sales.
    // The normal LocalStorage watcher remains enabled for all other keys.
    if (window.JROnlineSync && typeof window.JROnlineSync.pushKey === "function") {
        window.JROnlineSync.pushKey(SALES_KEY, salesJson).catch(function (e) {
            console.warn("JR Sales online push failed:", e);
        });
    }

}


/* =====================================================
   LOAD CUSTOMER FROM DUE MANAGEMENT
===================================================== */

function loadSelectedSaleCustomer() {

    const savedCustomer =
        localStorage.getItem(
            SELECTED_CUSTOMER_KEY
        );


    if (!savedCustomer) {

        return;

    }


    try {

        const customer =
            JSON.parse(
                savedCustomer
            );


        const customerName =
            document.getElementById(
                "customerName"
            );


        const customerMobile =
            document.getElementById(
                "customerMobile"
            );


        const customerAddress =
            document.getElementById(
                "customerAddress"
            );


        if (customerName) {

            customerName.value =
                customer.name || "";

        }


        if (customerMobile) {

            customerMobile.value =
                customer.phone ||
                customer.mobile ||
                "";

        }


        if (customerAddress) {

            customerAddress.value =
                customer.address || "";

        }

        const customerLookup =
            document.getElementById("customerLookup");

        if (customerLookup) {
            customerLookup.value =
                `${customer.name || ""}${customer.phone || customer.mobile ? " — " + (customer.phone || customer.mobile) : ""}`;
        }

        window.selectedSaleCustomerId =
            customer.id || null;


        localStorage.removeItem(
            SELECTED_CUSTOMER_KEY
        );

    }

    catch (error) {

        console.error(
            "Failed to load selected customer:",
            error
        );


        localStorage.removeItem(
            SELECTED_CUSTOMER_KEY
        );

    }

}


/* =====================================================
   LOAD EDIT SALE
===================================================== */

function loadEditSale() {

    const params =
        new URLSearchParams(
            window.location.search
        );


    const editId =
        params.get(
            "edit"
        );


    /*
     * New Sale
     */
    if (!editId) {

        editingSaleId =
            null;

        return;

    }


    const sales =
        getSales();


    const sale =
        sales.find(
            item =>
                String(
                    item.id
                ) ===
                String(
                    editId
                )
        );


    if (!sale) {

        alert(
            "Sale data not found."
        );


        editingSaleId =
            null;

        return;

    }


    editingSaleId =
        sale.id;


    /* =================================================
       HEADER
    ================================================= */

    const title =
        document.querySelector(
            ".header-title h1"
        );


    if (title) {

        title.textContent =
            "Edit Sale";

    }


    /* =================================================
       DATE
    ================================================= */

    const dateInput =
        document.getElementById(
            "saleDate"
        );


    if (dateInput) {

        dateInput.value =
            sale.saleDate ||
            sale.date ||
            "";

    }


    /* =================================================
       CART
    ================================================= */

    cart =
        Array.isArray(
            sale.items
        )

            ? sale.items.map(
                item => ({

                    id:
                        item.id ||
                        (
                            Date.now() +
                            Math.random()
                        ),

                    productName:
                        item.productName ||
                        item.name ||
                        "",

                    quantity:
                        Number(
                            item.quantity ??
                            item.qty ??
                            1
                        ),

                    buyingPrice:
                        Number(
                            item.buyingPrice ??
                            0
                        ),

                    sellingPrice:
                        Number(
                            item.sellingPrice ??
                            item.price ??
                            0
                        )

                })
            )

            : [];


    /* =================================================
       DISCOUNT
    ================================================= */

    const discount =
        document.getElementById(
            "discount"
        );


    if (discount) {

        discount.value =
            Number(
                sale.discount || 0
            );

    }


    /* =================================================
       PAID
    ================================================= */

    const paid =
        document.getElementById(
            "paidAmount"
        );


    if (paid) {

        paid.value =
            Number(
                sale.paidAmount ??
                sale.paid ??
                0
            );

    }


    /* =================================================
       PAYMENT TYPE
    ================================================= */

    paymentType =
        sale.paymentType ||
        (
            Number(
                sale.dueAmount ??
                sale.due ??
                0
            ) > 0
                ? "due"
                : "cash"
        );


    selectPayment(
        paymentType,
        true
    );


    /* =================================================
       CUSTOMER
    ================================================= */

    const customer =
        sale.customer || {};


    const customerName =
        document.getElementById(
            "customerName"
        );


    const customerMobile =
        document.getElementById(
            "customerMobile"
        );


    const customerAddress =
        document.getElementById(
            "customerAddress"
        );


    if (customerName) {

        customerName.value =
            customer.name || "";

    }


    if (customerMobile) {

        customerMobile.value =
            customer.mobile ||
            customer.phone ||
            "";

    }


    if (customerAddress) {

        customerAddress.value =
            customer.address || "";

    }

    const customerLookup =
        document.getElementById("customerLookup");

    if (customerLookup) {
        customerLookup.value =
            `${customer.name || ""}${customer.mobile || customer.phone ? " — " + (customer.mobile || customer.phone) : ""}`;
    }

    window.selectedSaleCustomerId =
        customer.id || null;


    renderCart();

    calculateTotals();

}


/* =====================================================
   ADD PRODUCT
===================================================== */

function addProduct() {

    const productNameInput =
        document.getElementById(
            "productName"
        );


    const quantityInput =
        document.getElementById(
            "quantity"
        );


    const buyingPriceInput =
        document.getElementById(
            "buyingPrice"
        );


    const sellingPriceInput =
        document.getElementById(
            "sellingPrice"
        );


    if (
        !productNameInput ||
        !quantityInput ||
        !buyingPriceInput ||
        !sellingPriceInput
    ) {

        console.error(
            "Required product fields are missing."
        );


        return;

    }


    const productName =
        productNameInput.value.trim();


    const quantity =
        Number(
            quantityInput.value
        );


    const buyingCode =
        buyingPriceInput.value.trim();


    const buyingPrice =
        decodeBuyingPriceCode(
            buyingCode
        );


    const sellingPrice =
        Number(
            sellingPriceInput.value
        );


    /* =================================================
       VALIDATION
    ================================================= */

    if (!productName) {

        alert(
            "Please enter product name."
        );


        productNameInput.focus();

        return;

    }


    if (
        !Number.isFinite(
            quantity
        ) ||
        quantity <= 0
    ) {

        alert(
            "Please enter a valid quantity."
        );


        quantityInput.focus();

        return;

    }


    if (
        buyingPrice === null
    ) {

        alert(
            "Please enter a valid Buying Code using R, A, S, E, L (capital/small letters matter)."
        );


        buyingPriceInput.focus();

        return;

    }


    if (
        !Number.isFinite(
            sellingPrice
        ) ||
        sellingPrice < 0
    ) {

        alert(
            "Please enter a valid selling price."
        );


        sellingPriceInput.focus();

        return;

    }


    /* =================================================
       PRODUCT OBJECT
    ================================================= */

    /* Catalog product (Products page): stock warning + keep its id */
    const catalogProductId =
        editingIndex !== -1 && cart[editingIndex]
            ? (cart[editingIndex].productId || "")
            : (window.__saleProductId || "");

    if (
        catalogProductId &&
        window.JRSaleScan &&
        !window.JRSaleScan.confirmStock(catalogProductId, quantity, editingIndex)
    ) {
        return;
    }

    const product = {

        id:
            editingIndex !== -1 &&
            cart[editingIndex]
                ? cart[editingIndex].id
                : (
                    Date.now() +
                    Math.random()
                ),

        productName:
            productName,

        quantity:
            quantity,

        buyingPrice:
            buyingPrice,

        buyingCode:
            buyingCode,

        sellingPrice:
            sellingPrice,

        productId:
            catalogProductId,

        barcode:
            (
                catalogProductId &&
                window.JRProducts &&
                (window.JRProducts.getById(catalogProductId) || {}).barcode
            ) || ""

    };


    /* =================================================
       UPDATE EXISTING PRODUCT
    ================================================= */

    if (
        editingIndex !== -1
    ) {

        cart[
            editingIndex
        ] =
            product;


        editingIndex =
            -1;


        resetProductButton();

    }


    /* =================================================
       ADD NEW PRODUCT
    ================================================= */

    else {

        cart.push(
            product
        );

    }


    saveCart();

    renderCart();

    calculateTotals();

    clearProductFields();

}


/* =====================================================
   EDIT PRODUCT
===================================================== */

function editProduct(
    index
) {

    if (
        index < 0 ||
        index >= cart.length
    ) {

        return;

    }


    const item =
        cart[index];


    const productName =
        document.getElementById(
            "productName"
        );


    const quantity =
        document.getElementById(
            "quantity"
        );


    const buyingPrice =
        document.getElementById(
            "buyingPrice"
        );


    const sellingPrice =
        document.getElementById(
            "sellingPrice"
        );


    if (productName) {

        productName.value =
            item.productName || "";

    }


    if (quantity) {

        quantity.value =
            item.quantity || 1;

    }


    if (buyingPrice) {

        buyingPrice.value =
            item.buyingCode ||
            encodeBuyingPriceCode(item.buyingPrice) ||
            "";

    }


    if (sellingPrice) {

        sellingPrice.value =
            item.sellingPrice || 0;

    }


    editingIndex =
        index;


    const button =
        document.getElementById(
            "productActionBtn"
        );


    if (button) {

        button.innerHTML = `

            <span class="material-icons">
                save
            </span>

            Update Product

        `;

    }


    window.scrollTo({

        top: 0,

        behavior: "smooth"

    });

}


/* =====================================================
   DELETE PRODUCT
===================================================== */

function deleteProduct(
    index
) {

    if (
        index < 0 ||
        index >= cart.length
    ) {

        return;

    }


    const item =
        cart[index];


    if (
        !confirm(
            `Delete "${item.productName}" from sale?`
        )
    ) {

        return;

    }


    cart.splice(
        index,
        1
    );


    if (
        editingIndex ===
        index
    ) {

        editingIndex =
            -1;


        resetProductButton();

    }


    else if (
        editingIndex >
        index
    ) {

        editingIndex--;

    }


    saveCart();

    renderCart();

    calculateTotals();

}


/* =====================================================
   RENDER CART
===================================================== */

function renderCart() {

    const container =
        document.getElementById(
            "cartItems"
        );


    const count =
        document.getElementById(
            "cartCount"
        );


    if (!container) {

        return;

    }


    /* =================================================
       EMPTY CART
    ================================================= */

    if (!cart.length) {

        container.innerHTML = `

            <div class="empty-cart">

                <span class="material-icons">
                    shopping_cart
                </span>

                <p>
                    No product added
                </p>

                <small>
                    Add products above
                </small>

            </div>

        `;


        if (count) {

            count.textContent =
                "0 Items";

        }


        return;

    }


    /* =================================================
       TOTAL QUANTITY
    ================================================= */

    const totalQuantity =
        cart.reduce(
            (
                sum,
                item
            ) =>
                sum +
                (
                    Number(
                        item.quantity
                    ) || 0
                ),
            0
        );


    if (count) {

        count.textContent =
            `${totalQuantity} Items`;

    }


    container.innerHTML =
        "";


    /* =================================================
       CART ITEMS
    ================================================= */

    cart.forEach(
        (
            item,
            index
        ) => {

            const quantity =
                Number(
                    item.quantity
                ) || 0;


            const buyingCode =
                item.buyingCode ||
                encodeBuyingPriceCode(
                    item.buyingPrice
                ) ||
                "";


            const sellingPrice =
                Number(
                    item.sellingPrice
                ) || 0;


            const itemTotal =
                quantity *
                sellingPrice;


            const element =
                document.createElement(
                    "div"
                );


            element.className =
                "cart-item";


            element.innerHTML = `

                <div class="cart-item-top">

                    <div>

                        <div class="cart-product-name">

                            ${escapeHTML(
                                item.productName
                            )}

                        </div>


                        <div class="cart-product-info">

                            Qty:
                            <strong>
                                ${quantity}
                            </strong>

                            <br>

                            Serial Code:
                            <strong>
                                ${escapeHTML(
                                    buyingCode
                                )}
                            </strong>

                            <br>

                            Selling Price:
                            <strong>
                                ৳${formatMoney(
                                    sellingPrice
                                )}
                            </strong>

                        </div>

                    </div>


                    <div class="cart-actions">

                        <button
                            type="button"
                            class="cart-edit-btn"
                            onclick="editProduct(${index})"
                        >

                            <span class="material-icons">
                                edit
                            </span>

                        </button>


                        <button
                            type="button"
                            class="cart-remove-btn"
                            onclick="deleteProduct(${index})"
                        >

                            <span class="material-icons">
                                delete
                            </span>

                        </button>

                    </div>

                </div>


                <div class="cart-item-total">

                    <span>
                        Item Total
                    </span>

                    <strong>
                        ৳${formatMoney(
                            itemTotal
                        )}
                    </strong>

                </div>

            `;


            container.appendChild(
                element
            );

        }
    );

}


/* =====================================================
   CALCULATE TOTALS
===================================================== */

function calculateTotals() {

    const subtotal =
        getTotalAmount();


    let discount =
        Number(
            document.getElementById(
                "discount"
            )?.value
        ) || 0;


    discount =
        Math.max(
            0,
            Math.min(
                discount,
                subtotal
            )
        );


    const discountInput =
        document.getElementById(
            "discount"
        );


    if (discountInput) {

        discountInput.value =
            discount;

    }


    const grandTotal =
        Math.max(
            0,
            subtotal -
            discount
        );


    let paid =
        Number(
            document.getElementById(
                "paidAmount"
            )?.value
        ) || 0;


    paid =
        Math.max(
            0,
            paid
        );


    let due =
        0;


    let change =
        0;


    if (
        paid <
        grandTotal
    ) {

        due =
            grandTotal -
            paid;

    }

    else if (
        paid >
        grandTotal
    ) {

        change =
            paid -
            grandTotal;

    }


    setText(
        "totalAmount",
        formatMoney(
            subtotal
        )
    );


    setText(
        "grandTotal",
        formatMoney(
            grandTotal
        )
    );


    setText(
        "dueAmount",
        formatMoney(
            due
        )
    );


    setText(
        "changeAmount",
        formatMoney(
            change
        )
    );

}


/* =====================================================
   PAYMENT TYPE
===================================================== */

function selectPayment(
    type,
    preservePaid = false
) {

    paymentType =
        type === "due"
            ? "due"
            : "cash";


    const cashBtn =
        document.getElementById(
            "cashBtn"
        );


    const dueBtn =
        document.getElementById(
            "dueBtn"
        );


    const paidInput =
        document.getElementById(
            "paidAmount"
        );


    if (
        paymentType === "cash"
    ) {

        cashBtn?.classList.add(
            "active"
        );


        dueBtn?.classList.remove(
            "active"
        );


        if (
            paidInput &&
            !preservePaid
        ) {

            paidInput.value =
                getGrandTotal();

        }

    }

    else {

        cashBtn?.classList.remove(
            "active"
        );


        dueBtn?.classList.add(
            "active"
        );


        if (
            paidInput &&
            !preservePaid
        ) {

            paidInput.value =
                "0";

        }

    }


    calculateTotals();

}


/* =====================================================
   COMPLETE SALE
===================================================== */

function completeSale() {

    /* =================================================
       CART VALIDATION
    ================================================= */

    if (!cart.length) {

        alert(
            "Please add at least one product."
        );

        return;

    }


    /* =================================================
       DATE
    ================================================= */

    const saleDate =
        document.getElementById(
            "saleDate"
        )?.value;


    if (!saleDate) {

        alert(
            "Please select sale date."
        );

        return;

    }


    /* =================================================
       TOTAL
    ================================================= */

    const subtotal =
        getTotalAmount();


    let discount =
        Number(
            document.getElementById(
                "discount"
            )?.value
        ) || 0;


    discount =
        Math.max(
            0,
            Math.min(
                discount,
                subtotal
            )
        );


    const grandTotal =
        Math.max(
            0,
            subtotal -
            discount
        );


    let paidAmount =
        Number(
            document.getElementById(
                "paidAmount"
            )?.value
        ) || 0;


    paidAmount =
        Math.max(
            0,
            paidAmount
        );


    let dueAmount =
        0;


    let changeAmount =
        0;


    /* =================================================
       DUE / CHANGE
    ================================================= */

    if (
        paidAmount <
        grandTotal
    ) {

        dueAmount =
            grandTotal -
            paidAmount;

    }

    else if (
        paidAmount >
        grandTotal
    ) {

        changeAmount =
            paidAmount -
            grandTotal;

    }


    /* =================================================
       CASH SALE VALIDATION
    ================================================= */

    if (
        paymentType === "cash" &&
        dueAmount > 0
    ) {

        alert(
            "Cash Sale must be fully paid. Select Due Sale for partial payment."
        );

        return;

    }


    /* =================================================
       CUSTOMER
    ================================================= */

    const customerName =
        document.getElementById(
            "customerName"
        )?.value.trim() || "";


    const customerMobile =
        document.getElementById(
            "customerMobile"
        )?.value.trim() || "";


    const customerAddress =
        document.getElementById(
            "customerAddress"
        )?.value.trim() || "";


    /* =================================================
       DUE CUSTOMER VALIDATION
    ================================================= */

    if (
        dueAmount > 0 &&
        !customerName
    ) {

        alert(
            "Customer Name is required because this sale has due."
        );


        document.getElementById(
            "customerName"
        )?.focus();


        return;

    }


    if (
        dueAmount > 0 &&
        !customerMobile
    ) {

        alert(
            "Customer Mobile is required because this sale has due."
        );


        document.getElementById(
            "customerMobile"
        )?.focus();


        return;

    }


    if (
        dueAmount > 0 &&
        !customerAddress
    ) {

        alert(
            "Customer Address is required because this sale has due."
        );


        document.getElementById(
            "customerAddress"
        )?.focus();


        return;

    }


    const customer = {

        id:
            window.selectedSaleCustomerId ||
            null,

        name:
            customerName ||
            "Walk-in Customer",

        mobile:
            customerMobile,

        address:
            customerAddress

    };


    /* =================================================
       PROFIT
    ================================================= */

    const profit =
        calculateSaleProfit(
            cart,
            discount
        );


    /* =================================================
       GET SALES
    ================================================= */

    const sales =
        getSales();


    /* =================================================
       EDIT EXISTING SALE
    ================================================= */

    if (
        editingSaleId !== null
    ) {

        const index =
            sales.findIndex(
                item =>
                    String(
                        item.id
                    ) ===
                    String(
                        editingSaleId
                    )
            );


        if (index === -1) {

            alert(
                "Original sale not found."
            );

            return;

        }


        const oldSale =
            sales[index];


        const updatedSale = {

            ...oldSale,

            saleDate:
                saleDate,

            paymentType:
                paymentType,

            customer:
                customer,

            items:
                createSaleItems(),

            totalAmount:
                subtotal,

            discount:
                discount,

            grandTotal:
                grandTotal,

            paidAmount:
                paidAmount,

            dueAmount:
                dueAmount,

            changeAmount:
                changeAmount,

            profit:
                profit,

            updatedAt:
                new Date().toISOString()

        };


        /*
         * Update Sale
         */

        sales[index] =
            updatedSale;


        saveSales(
            sales
        );


        /*
         * Update customer due
         */

        updateCustomerDueAfterEdit(
            oldSale,
            updatedSale
        );


        clearSaleStorage();


        alert(
            "Sale updated successfully."
        );


        window.location.href =
            "sale-list.html";


        return;

    }


    /* =================================================
       NEW SALE
    ================================================= */

    const sale = {

        id:
            Date.now(),

        /*
         * Invoice comes from
         * Invoice Settings
         */

        invoice:
            createSaleInvoiceNumber(),

        saleDate:
            saleDate,

        paymentType:
            paymentType,

        customer:
            customer,

        items:
            createSaleItems(),

        totalAmount:
            subtotal,

        discount:
            discount,

        grandTotal:
            grandTotal,

        paidAmount:
            paidAmount,

        dueAmount:
            dueAmount,

        changeAmount:
            changeAmount,

        /*
         * Profit is saved,
         * not displayed in cart.
         */

        profit:
            profit,

        createdAt:
            new Date().toISOString()

    };


    sales.push(
        sale
    );


    saveSales(
        sales
    );


    /* =================================================
       SAVE CUSTOMER
    ================================================= */

    if (
        customerName
    ) {

        saveCustomer(
            customer,
            dueAmount
        );

    }


    /* =================================================
       CLEAR TEMP DATA
    ================================================= */

    clearSaleStorage();


    alert(
        dueAmount > 0
            ? "Due Sale completed successfully."
            : "Sale completed successfully."
    );


    window.location.href =
        "sale-list.html";

}


/* =====================================================
   CALCULATE PROFIT
=====================================================

   Profit:

   (Selling Price - Buying Price)
   × Quantity
   - Discount
===================================================== */

function calculateSaleProfit(
    items,
    discount = 0
) {

    if (
        !Array.isArray(
            items
        )
    ) {

        return 0;

    }


    let totalBuying =
        0;


    let totalSelling =
        0;


    items.forEach(
        item => {

            const quantity =
                Number(
                    item.quantity
                ) || 0;


            const buyingPrice =
                Number(
                    item.buyingPrice
                ) || 0;


            const sellingPrice =
                Number(
                    item.sellingPrice
                ) || 0;


            totalBuying +=
                buyingPrice *
                quantity;


            totalSelling +=
                sellingPrice *
                quantity;

        }
    );


    return (

        totalSelling -

        totalBuying -

        (
            Number(
                discount
            ) || 0
        )

    );

}


/* =====================================================
   CREATE SALE ITEMS
===================================================== */

function createSaleItems() {

    return cart.map(
        item => ({

            id:
                item.id,

            productName:
                item.productName,

            quantity:
                Number(
                    item.quantity
                ) || 0,

            buyingPrice:
                Number(
                    item.buyingPrice
                ) || 0,

            buyingCode:
                item.buyingCode ||
                encodeBuyingPriceCode(item.buyingPrice) ||
                "",

            sellingPrice:
                Number(
                    item.sellingPrice
                ) || 0,

            productId:
                item.productId || "",

            barcode:
                item.barcode || ""

        })
    );

}


/* =====================================================
   INVOICE SETTINGS
===================================================== */

function getSaleInvoiceSettings() {

    const DEFAULT_SETTINGS = {

        prefix:
            "INV-",

        startNumber:
            1,

        nextNumber:
            1,

        footerMessage:
            "Thank you for shopping with us."

    };


    try {

        const saved =
            localStorage.getItem(
                INVOICE_SETTINGS_KEY
            );


        if (!saved) {

            return {
                ...DEFAULT_SETTINGS
            };

        }


        const data =
            JSON.parse(
                saved
            );


        return {

            ...DEFAULT_SETTINGS,

            ...data

        };

    }

    catch (error) {

        console.error(
            "Invoice settings load error:",
            error
        );


        return {
            ...DEFAULT_SETTINGS
        };

    }

}


/* =====================================================
   FORMAT INVOICE NUMBER
===================================================== */

function formatSaleInvoiceNumber(
    prefix,
    number
) {

    const safePrefix =
        String(
            prefix || "INV-"
        );


    const safeNumber =
        Math.max(
            1,
            Number(
                number
            ) || 1
        );


    return (

        safePrefix +

        String(
            safeNumber
        ).padStart(
            4,
            "0"
        )

    );

}


/* =====================================================
   CREATE NEXT INVOICE NUMBER
===================================================== */

function createSaleInvoiceNumber() {

    const settings =
        getSaleInvoiceSettings();

    const prefix = String(settings.prefix || "INV-");

    /*
     * IMPORTANT ONLINE-SYNC FIX:
     * Do not trust only jrInvoiceSettings.nextNumber.
     * If the app was reopened before the previous settings push
     * reached Supabase, an older nextNumber could be pulled back
     * and the same invoice could be generated again.
     *
     * Always calculate the next number from the invoices already
     * present in local jrSales, then take the larger value from
     * the saved counter. This makes the counter self-healing.
     */
    const sales = getSales();
    let maxExisting = 0;

    for (const sale of sales) {
        const invoice = String(sale?.invoice || "").trim();
        if (!invoice || !invoice.startsWith(prefix)) continue;

        const tail = invoice.slice(prefix.length);
        const n = Number(tail);
        if (Number.isFinite(n) && n >= 1) {
            maxExisting = Math.max(maxExisting, Math.floor(n));
        }
    }

    const savedNext = Number(settings.nextNumber);
    const start = Number(settings.startNumber);

    let currentNumber = Math.max(
        1,
        Number.isFinite(savedNext) ? Math.floor(savedNext) : 1,
        Number.isFinite(start) ? Math.floor(start) : 1,
        maxExisting + 1
    );

    const invoiceNumber =
        formatSaleInvoiceNumber(prefix, currentNumber);

    settings.nextNumber = currentNumber + 1;

    const settingsJson = JSON.stringify(settings);
    localStorage.setItem(
        INVOICE_SETTINGS_KEY,
        settingsJson
    );

    /*
     * Push the counter immediately. The normal storage watcher uses
     * a 700ms debounce, which is unsafe if the app is closed/reloaded
     * immediately after a sale.
     */
    if (window.JROnlineSync && typeof window.JROnlineSync.pushKey === "function") {
        window.JROnlineSync.pushKey(
            INVOICE_SETTINGS_KEY,
            settingsJson
        ).catch(function (e) {
            console.warn("JR invoice settings online push failed:", e);
        });
    }

    return invoiceNumber;

}


/* =====================================================
   SAVE CUSTOMER
===================================================== */

function saveCustomer(
    customer,
    dueAmount
) {

    try {

        const customers =
            JSON.parse(
                localStorage.getItem(
                    CUSTOMERS_KEY
                ) || "[]"
            );


        const mobile =
            window.JRDueCore
                ? JRDueCore.normalizePhone(customer.mobile || customer.phone || "")
                : String(customer.mobile || customer.phone || "").trim();


        let index =
            -1;


        /*
         * Find the existing customer by ID first,
         * then mobile, then name. This prevents duplicates
         * when an old customer is selected from the picker.
         */

        if (customer.id) {
            index = customers.findIndex(
                item => String(item.id) === String(customer.id)
            );
        }

        if (index === -1 && mobile) {
            index = customers.findIndex(
                item =>
                    String(item.mobile || item.phone || "").trim() === mobile
            );
        }

        if (index === -1 && customer.name && !mobile) {
            const normalizedName = String(customer.name).trim().toLowerCase();
            index = customers.findIndex(
                item =>
                    !String(item.mobile || item.phone || "").trim() &&
                    String(item.name || "").trim().toLowerCase() === normalizedName
            );
        }


        /* =================================================
           EXISTING CUSTOMER
        ================================================= */

        if (
            index !== -1
        ) {

            const existing =
                customers[index];


            existing.name =
                customer.name;


            existing.mobile =
                customer.mobile;


            existing.address =
                customer.address;


            existing.totalDue =
                Math.max(
                    0,
                    (
                        Number(
                            existing.totalDue
                        ) || 0
                    ) +
                    (
                        Number(
                            dueAmount
                        ) || 0
                    )
                );

        }


        /* =================================================
           NEW CUSTOMER
        ================================================= */

        else {

            customers.push({

                id:
                    customer.id ||
                    (
                        Date.now() +
                        Math.random()
                    ),

                name:
                    customer.name,

                mobile:
                    customer.mobile,

                address:
                    customer.address,

                totalDue:
                    Number(
                        dueAmount
                    ) || 0,

                createdAt:
                    new Date().toISOString()

            });

        }


        localStorage.setItem(
            CUSTOMERS_KEY,
            JSON.stringify(
                customers
            )
        );

        // Recalculate current due from the canonical formula.
        if (window.JRDueCore) {
            JRDueCore.syncStoredCustomerDue();
        }

    }

    catch (error) {

        console.error(
            "Customer save error:",
            error
        );

    }

}


/* =====================================================
   UPDATE CUSTOMER DUE AFTER EDIT
===================================================== */

function updateCustomerDueAfterEdit(
    oldSale,
    newSale
) {

    try {

        const customers =
            JSON.parse(
                localStorage.getItem(
                    CUSTOMERS_KEY
                ) || "[]"
            );


        if (
            !Array.isArray(
                customers
            )
        ) {

            return;

        }


        const oldDue =
            Math.max(
                0,
                Number(
                    oldSale?.dueAmount ??
                    oldSale?.due ??
                    0
                )
            );


        const newDue =
            Math.max(
                0,
                Number(
                    newSale?.dueAmount ??
                    newSale?.due ??
                    0
                )
            );


        const oldMobile =
            String(
                oldSale?.customer?.mobile ||
                oldSale?.customer?.phone ||
                ""
            ).trim();


        const newMobile =
            String(
                newSale?.customer?.mobile ||
                newSale?.customer?.phone ||
                ""
            ).trim();


        /* =================================================
           SAME CUSTOMER
        ================================================= */

        if (
            oldMobile &&
            newMobile &&
            oldMobile === newMobile
        ) {

            const index =
                customers.findIndex(
                    item =>
                        String(
                            item.mobile || ""
                        ).trim() ===
                        oldMobile
                );


            if (
                index !== -1
            ) {

                customers[index].name =
                    newSale.customer.name;


                customers[index].mobile =
                    newSale.customer.mobile;


                customers[index].address =
                    newSale.customer.address;


                customers[index].totalDue =
                    Math.max(
                        0,
                        (
                            Number(
                                customers[index].totalDue
                            ) || 0
                        ) -
                        oldDue +
                        newDue
                    );

            }

            else if (
                newDue > 0
            ) {

                customers.push({

                    id:
                        newSale.customer.id ||
                        (
                            Date.now() +
                            Math.random()
                        ),

                    name:
                        newSale.customer.name,

                    mobile:
                        newSale.customer.mobile,

                    address:
                        newSale.customer.address,

                    totalDue:
                        newDue,

                    createdAt:
                        new Date().toISOString()

                });

            }

        }


        /* =================================================
           CUSTOMER CHANGED
        ================================================= */

        else {

            /*
             * Remove old customer's due
             */

            if (oldMobile) {

                const oldIndex =
                    customers.findIndex(
                        item =>
                            String(
                                item.mobile || ""
                            ).trim() ===
                            oldMobile
                    );


                if (
                    oldIndex !== -1
                ) {

                    customers[oldIndex].totalDue =
                        Math.max(
                            0,
                            (
                                Number(
                                    customers[oldIndex].totalDue
                                ) || 0
                            ) -
                            oldDue
                        );

                }

            }


            /*
             * Add new customer's due
             */

            if (
                newDue > 0 &&
                newMobile
            ) {

                const newIndex =
                    customers.findIndex(
                        item =>
                            String(
                                item.mobile || ""
                            ).trim() ===
                            newMobile
                    );


                if (
                    newIndex !== -1
                ) {

                    customers[newIndex].name =
                        newSale.customer.name;


                    customers[newIndex].mobile =
                        newSale.customer.mobile;


                    customers[newIndex].address =
                        newSale.customer.address;


                    customers[newIndex].totalDue =
                        Math.max(
                            0,
                            (
                                Number(
                                    customers[newIndex].totalDue
                                ) || 0
                            ) +
                            newDue
                        );

                }

                else {

                    customers.push({

                        id:
                            newSale.customer.id ||
                            (
                                Date.now() +
                                Math.random()
                            ),

                        name:
                            newSale.customer.name,

                        mobile:
                            newSale.customer.mobile,

                        address:
                            newSale.customer.address,

                        totalDue:
                            newDue,

                        createdAt:
                            new Date().toISOString()

                    });

                }

            }

        }


        localStorage.setItem(
            CUSTOMERS_KEY,
            JSON.stringify(
                customers
            )
        );

        if (window.JRDueCore) {
            JRDueCore.syncStoredCustomerDue();
        }

    }

    catch (error) {

        console.error(
            "Customer due update error:",
            error
        );

    }

}


/* =====================================================
   TOTAL AMOUNT
===================================================== */

function getTotalAmount() {

    return cart.reduce(
        (
            total,
            item
        ) => {

            const quantity =
                Number(
                    item.quantity
                ) || 0;


            const sellingPrice =
                Number(
                    item.sellingPrice
                ) || 0;


            return (
                total +
                (
                    sellingPrice *
                    quantity
                )
            );

        },
        0
    );

}


/* =====================================================
   GRAND TOTAL
===================================================== */

function getGrandTotal() {

    const total =
        getTotalAmount();


    let discount =
        Number(
            document.getElementById(
                "discount"
            )?.value
        ) || 0;


    discount =
        Math.max(
            0,
            Math.min(
                discount,
                total
            )
        );


    return Math.max(
        0,
        total -
        discount
    );

}


/* =====================================================
   CART STORAGE
===================================================== */

function saveCart() {

    localStorage.setItem(
        CART_KEY,
        JSON.stringify(
            cart
        )
    );

}


/*
 * Kept only for manual use if needed.
 *
 * IMPORTANT:
 * This function is NOT called automatically
 * for New Sale.
 */

function loadCart() {

    try {

        const saved =
            localStorage.getItem(
                CART_KEY
            );


        cart =
            saved
                ? normalizeCartBuyingCodes(
                    JSON.parse(saved) || []
                )
                : [];

    }

    catch (error) {

        cart = [];

    }


    renderCart();

    calculateTotals();

}


/* =====================================================
   CLEAR SALE STORAGE
===================================================== */

function clearSaleStorage() {

    cart = [];

    editingIndex =
        -1;

    editingSaleId =
        null;


    localStorage.removeItem(
        CART_KEY
    );


    localStorage.removeItem(
        SELECTED_CUSTOMER_KEY
    );


    window.selectedSaleCustomerId =
        null;

}


/* =====================================================
   CLEAR SALE
===================================================== */

function clearSale() {

    if (
        !confirm(
            "Are you sure you want to clear this sale?"
        )
    ) {

        return;

    }


    cart = [];

    editingIndex =
        -1;


    const fields = [

        "productName",

        "buyingPrice",

        "sellingPrice",

        "customerName",

        "customerMobile",

        "customerAddress"

    ];


    fields.forEach(
        id => {

            const element =
                document.getElementById(
                    id
                );


            if (element) {

                element.value =
                    "";

            }

        }
    );


    const quantity =
        document.getElementById(
            "quantity"
        );


    if (quantity) {

        quantity.value =
            "1";

    }


    const discount =
        document.getElementById(
            "discount"
        );


    if (discount) {

        discount.value =
            "0";

    }


    const paidAmount =
        document.getElementById(
            "paidAmount"
        );


    if (paidAmount) {

        paidAmount.value =
            "0";

    }


    localStorage.removeItem(
        CART_KEY
    );


    localStorage.removeItem(
        SELECTED_CUSTOMER_KEY
    );


    window.selectedSaleCustomerId =
        null;


    selectPayment(
        "cash"
    );


    resetProductButton();

    renderCart();

    calculateTotals();

}


/* =====================================================
   CLEAR PRODUCT FIELDS
===================================================== */

function clearProductFields() {

    const productName =
        document.getElementById(
            "productName"
        );


    const quantity =
        document.getElementById(
            "quantity"
        );


    const buyingPrice =
        document.getElementById(
            "buyingPrice"
        );


    const sellingPrice =
        document.getElementById(
            "sellingPrice"
        );


    if (productName) {

        productName.value =
            "";

    }


    if (quantity) {

        quantity.value =
            "1";

    }


    if (buyingPrice) {

        buyingPrice.value =
            "";

    }


    if (sellingPrice) {

        sellingPrice.value =
            "";

    }


    window.__saleProductId = "";

    productName?.focus();

}


/* =====================================================
   RESET PRODUCT BUTTON
===================================================== */

function resetProductButton() {

    const button =
        document.getElementById(
            "productActionBtn"
        );


    if (!button) {

        return;

    }


    button.innerHTML = `

        <span class="material-icons">
            add
        </span>

        Add Product

    `;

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

        history.back();

        return;

    }


    window.location.href =
        "dashboard.html";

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
   MONEY
===================================================== */

function formatMoney(
    value
) {

    return Number(
        value || 0
    ).toFixed(
        2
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
   END
===================================================== */