/* =====================================================
   JR POS
   PURCHASE MANAGEMENT
   CLEAN FINAL JS
   - Purchase List
   - Add / Edit
   - Details
   - Delete Confirm
   - Supplier Due Payment
   - Summary
   - Search
===================================================== */

(() => {
    "use strict";

    /* =================================================
       STORAGE
    ================================================= */

    const PURCHASE_KEY = "purchases";
    const PRODUCT_KEY = "products";

    let purchases = [];
    let products = [];

    let editingPurchaseId = null;
    let deletingPurchaseId = null;
    let paymentPurchaseId = null;


    /* =================================================
       DOM
    ================================================= */

    const $ = (selector) =>
        document.querySelector(selector);

    const $$ = (selector) =>
        Array.from(document.querySelectorAll(selector));


    /* =================================================
       INIT
    ================================================= */

    document.addEventListener("DOMContentLoaded", () => {

        loadData();

        bindEvents();

        setupPurchaseDateFilter();

        setDefaultDate();

        renderPurchaseList();

        updateSummary();

    });


    /* =================================================
       LOAD DATA
    ================================================= */

    function loadData() {

        try {

            purchases =
                JSON.parse(
                    localStorage.getItem(PURCHASE_KEY) || "[]"
                );

            if (!Array.isArray(purchases)) {
                purchases = [];
            }

        } catch (error) {

            console.error(
                "Purchase data load error:",
                error
            );

            purchases = [];

        }


        try {

            products =
                JSON.parse(
                    localStorage.getItem(PRODUCT_KEY) || "[]"
                );

            if (!Array.isArray(products)) {
                products = [];
            }

        } catch (error) {

            console.error(
                "Product data load error:",
                error
            );

            products = [];

        }

    }


    /* =================================================
       SAVE PURCHASES
    ================================================= */

    function savePurchases() {

        localStorage.setItem(
            PURCHASE_KEY,
            JSON.stringify(purchases)
        );

    }


    /* =================================================
       EVENTS
    ================================================= */

    function bindEvents() {

        /* ---------------------------------------------
           ADD PURCHASE
        --------------------------------------------- */

        $("#addPurchaseButton")
            ?.addEventListener(
                "click",
                () => openPurchaseModal()
            );


        $("#emptyAddPurchase")
            ?.addEventListener(
                "click",
                () => openPurchaseModal()
            );


        /* ---------------------------------------------
           CLOSE ADD / EDIT MODAL
        --------------------------------------------- */

        $("#modalClose")
            ?.addEventListener(
                "click",
                closeAllModals
            );


        $("#cancelPurchase")
            ?.addEventListener(
                "click",
                closeAllModals
            );


        /* ---------------------------------------------
           ADD PRODUCT
        --------------------------------------------- */

        $("#addProductButton")
            ?.addEventListener(
                "click",
                () => addProductRow()
            );


        /* ---------------------------------------------
           PURCHASE FORM
        --------------------------------------------- */

        $("#purchaseForm")
            ?.addEventListener(
                "submit",
                handlePurchaseSubmit
            );


        /* ---------------------------------------------
           PAID INPUT
        --------------------------------------------- */

        $("#paidAmount")
            ?.addEventListener(
                "input",
                calculatePurchaseTotal
            );


        /* ---------------------------------------------
           PRODUCT ROW INPUT
        --------------------------------------------- */

        document.addEventListener(
            "input",
            event => {

                if (
                    event.target.closest(
                        ".product-row"
                    )
                ) {

                    calculatePurchaseTotal();

                }

            }
        );


        /* ---------------------------------------------
           PRODUCT ROW DELETE
        --------------------------------------------- */

        document.addEventListener(
            "click",
            event => {

                const button =
                    event.target.closest(
                        ".remove-product, .delete-product"
                    );

                if (!button) return;

                const row =
                    button.closest(
                        ".product-row"
                    );

                if (row) {
                    removeProductRow(row);
                }

            }
        );


        /* ---------------------------------------------
           PURCHASE DETAILS
        --------------------------------------------- */

        document.addEventListener(
            "click",
            event => {

                const item =
                    event.target.closest(
                        ".purchase-item"
                    );

                if (!item) return;

                const id =
                    item.dataset.id;

                if (id) {
                    openPurchaseDetails(id);
                }

            }
        );


        /* ---------------------------------------------
           DETAILS CLOSE
        --------------------------------------------- */

        $("#detailsClose")
            ?.addEventListener(
                "click",
                closeAllModals
            );


        /* ---------------------------------------------
           DETAILS EDIT
        --------------------------------------------- */

        $("#editPurchaseButton")
            ?.addEventListener(
                "click",
                () => {

                    const id =
                        $("#editPurchaseButton")
                            .dataset.id;

                    if (id) {
                        editPurchase(id);
                    }

                }
            );


        /* ---------------------------------------------
           DETAILS DELETE
        --------------------------------------------- */

        $("#deletePurchaseButton")
            ?.addEventListener(
                "click",
                () => {

                    const id =
                        $("#deletePurchaseButton")
                            .dataset.id;

                    if (id) {
                        openDeleteConfirm(id);
                    }

                }
            );


        /* ---------------------------------------------
           PAY DUE
        --------------------------------------------- */

        $("#payDueButton")
            ?.addEventListener(
                "click",
                openPaymentModal
            );


        /* ---------------------------------------------
           PAYMENT CLOSE
        --------------------------------------------- */

        $("#paymentModalClose")
            ?.addEventListener(
                "click",
                closePaymentModal
            );


        $("#cancelPayment")
            ?.addEventListener(
                "click",
                closePaymentModal
            );


        /* ---------------------------------------------
           PAYMENT FORM
        --------------------------------------------- */

        $("#paymentForm")
            ?.addEventListener(
                "submit",
                handlePaymentSubmit
            );


        /* ---------------------------------------------
           DELETE CONFIRM
        --------------------------------------------- */

        $("#cancelDelete")
            ?.addEventListener(
                "click",
                closeDeleteConfirm
            );


        $("#confirmDelete")
            ?.addEventListener(
                "click",
                confirmDeletePurchase
            );


        /* ---------------------------------------------
           SEARCH
        --------------------------------------------- */

        $("#searchButton")
            ?.addEventListener(
                "click",
                toggleSearch
            );


        $("#closeSearch")
            ?.addEventListener(
                "click",
                closeSearch
            );


        $("#searchInput")
            ?.addEventListener(
                "input",
                event => {

                    renderPurchaseList(
                        event.target.value
                    );

                }
            );


        /* ---------------------------------------------
           OVERLAY CLICK
        --------------------------------------------- */

        document.addEventListener(
            "click",
            event => {

                if (
                    event.target.id ===
                    "purchaseModal"
                ) {

                    closePurchaseModal();

                }


                if (
                    event.target.id ===
                    "detailsModal"
                ) {

                    closeDetailsModal();

                }


                if (
                    event.target.id ===
                    "paymentModal"
                ) {

                    closePaymentModal();

                }


                if (
                    event.target.id ===
                    "deleteModal"
                ) {

                    closeDeleteConfirm();

                }

            }
        );


        /* ---------------------------------------------
           ESC
        --------------------------------------------- */

        document.addEventListener(
            "keydown",
            event => {

                if (
                    event.key === "Escape"
                ) {

                    closeAllModals();

                    closeDeleteConfirm();

                }

            }
        );

    }


    /* =================================================
       DEFAULT DATE
    ================================================= */

    function setDefaultDate() {

        const input =
            $("#purchaseDate");

        if (
            input &&
            !input.value
        ) {

            input.value =
                getToday();

        }

    }


    /* =================================================
       OPEN ADD / EDIT PURCHASE
    ================================================= */

    function openPurchaseModal(
        purchase = null
    ) {

        const modal =
            $("#purchaseModal");

        const form =
            $("#purchaseForm");

        if (!modal || !form) return;


        editingPurchaseId =
            purchase
                ? purchase.id
                : null;


        form.reset();


        $("#purchaseId").value =
            purchase?.id || "";


        $("#modalTitle").textContent =
            purchase
                ? "Edit Purchase"
                : "Add Purchase";


        $("#supplierName").value =
            purchase?.supplier || "";


        $("#purchaseDate").value =
            purchase?.date || getToday();


        $("#paidAmount").value =
            purchase?.paid ?? 0;


        $("#purchaseNote").value =
            purchase?.note || "";


        clearProductRows();


        if (
            purchase &&
            Array.isArray(
                purchase.products
            ) &&
            purchase.products.length
        ) {

            purchase.products.forEach(
                product =>
                    addProductRow(product)
            );

        } else {

            addProductRow();

        }


        calculatePurchaseTotal();


        modal.classList.add("active");

        modal.style.zIndex = "3000";

        document.body.style.overflow =
            "hidden";

    }


    /* =================================================
       CLOSE PURCHASE MODAL
    ================================================= */

    function closePurchaseModal() {

        const modal =
            $("#purchaseModal");

        if (modal) {

            modal.classList.remove(
                "active"
            );

        }

        editingPurchaseId = null;

        restoreBodyScroll();

    }


    /* =================================================
       CLOSE DETAILS
    ================================================= */

    function closeDetailsModal() {

        const modal =
            $("#detailsModal");

        if (modal) {

            modal.classList.remove(
                "active"
            );

        }

        restoreBodyScroll();

    }


    /* =================================================
       CLOSE ALL NORMAL MODALS
    ================================================= */

    function closeAllModals() {

        $("#purchaseModal")
            ?.classList.remove("active");

        $("#detailsModal")
            ?.classList.remove("active");

        $("#paymentModal")
            ?.classList.remove("active");

        editingPurchaseId = null;

        paymentPurchaseId = null;

        restoreBodyScroll();

    }


    /* =================================================
       BODY SCROLL
    ================================================= */

    function restoreBodyScroll() {

        const anyActive =
            $(
                ".purchase-modal-overlay.active, " +
                ".confirm-overlay.active"
            );

        if (!anyActive) {

            document.body.style.overflow =
                "";

        }

    }


    /* =================================================
       PRODUCT ROW
    ================================================= */

    function clearProductRows() {

        const container =
            $("#productRows");

        if (container) {

            container.innerHTML = "";

        }

    }


    function addProductRow(
        data = {}
    ) {

        const container =
            $("#productRows");

        if (!container) return;


        const row =
            document.createElement("div");

        row.className =
            "product-row";


        const index =
            container.children.length + 1;


        row.innerHTML = `

            <div class="serial-number">
                ${index}
            </div>

            <div class="product-field">

                <label>
                    Product
                </label>

                <input
                    type="text"
                    class="product-name"
                    placeholder="Product name"
                    value="${escapeAttribute(
                        data.name || ""
                    )}"
                    autocomplete="off"
                >

            </div>

            <div class="product-field">

                <label>
                    Amount
                </label>

                <input
                    type="number"
                    class="product-amount-input"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value="${data.amount ?? ""}"
                >

            </div>

            <button
                type="button"
                class="remove-product"
                aria-label="Remove product"
            >

                <span class="material-icons">
                    delete
                </span>

            </button>

        `;


        container.appendChild(row);

        updateSerialNumbers();

        calculatePurchaseTotal();

    }


    function removeProductRow(row) {

        const container =
            $("#productRows");

        if (!container) return;


        if (
            container.children.length === 1
        ) {

            const name =
                row.querySelector(
                    ".product-name"
                );

            const amount =
                row.querySelector(
                    ".product-amount-input"
                );

            if (name) {
                name.value = "";
            }

            if (amount) {
                amount.value = "";
            }

        } else {

            row.remove();

        }


        updateSerialNumbers();

        calculatePurchaseTotal();

    }


    function updateSerialNumbers() {

        $$(".product-row")
            .forEach(
                (row, index) => {

                    const serial =
                        row.querySelector(
                            ".serial-number"
                        );

                    if (serial) {

                        serial.textContent =
                            index + 1;

                    }

                }
            );

    }


    /* =================================================
       CALCULATE
    ================================================= */

    function calculatePurchaseTotal() {

        let total = 0;


        $$(".product-row")
            .forEach(row => {

                const input =
                    row.querySelector(
                        ".product-amount-input"
                    );

                if (!input) return;

                total +=
                    Number(input.value) || 0;

            });


        const paid =
            Number(
                $("#paidAmount")?.value
            ) || 0;


        const due =
            Math.max(
                0,
                total - paid
            );


        if ($("#formTotalAmount")) {

            $("#formTotalAmount")
                .textContent =
                formatMoney(total);

        }


        if ($("#formDueAmount")) {

            $("#formDueAmount")
                .textContent =
                formatMoney(due);

        }

    }


    /* =================================================
       COLLECT PRODUCTS
    ================================================= */

    function collectProducts() {

        const result = [];


        $$(".product-row")
            .forEach(row => {

                const name =
                    row.querySelector(
                        ".product-name"
                    )?.value.trim() || "";


                const amount =
                    Number(
                        row.querySelector(
                            ".product-amount-input"
                        )?.value
                    ) || 0;


                if (
                    name &&
                    amount > 0
                ) {

                    result.push({
                        name,
                        amount
                    });

                }

            });


        return result;

    }


    /* =================================================
       SAVE PURCHASE
    ================================================= */

    function handlePurchaseSubmit(
        event
    ) {

        event.preventDefault();


        const supplier =
            $("#supplierName")
                ?.value.trim() || "";


        const date =
            $("#purchaseDate")
                ?.value || getToday();


        const paid =
            Number(
                $("#paidAmount")?.value
            ) || 0;


        const note =
            $("#purchaseNote")
                ?.value.trim() || "";


        const productList =
            collectProducts();


        if (!supplier) {

            showToast(
                "Supplier name is required",
                "error"
            );

            return;

        }


        if (!productList.length) {

            showToast(
                "Add at least one product",
                "error"
            );

            return;

        }


        const total =
            productList.reduce(
                (sum, item) =>
                    sum + item.amount,
                0
            );


        if (total <= 0) {

            showToast(
                "Purchase amount must be greater than 0",
                "error"
            );

            return;

        }


        if (paid > total) {

            showToast(
                "Paid amount cannot be greater than total",
                "error"
            );

            return;

        }


        const due =
            total - paid;


        const now =
            new Date().toISOString();


        if (editingPurchaseId) {

            const index =
                purchases.findIndex(
                    item =>
                        String(item.id) ===
                        String(editingPurchaseId)
                );


            if (index !== -1) {

                purchases[index] = {

                    ...purchases[index],

                    supplier,
                    date,
                    products:
                        productList,
                    total,
                    paid,
                    due,
                    note,
                    updatedAt: now

                };

            }

            showToast(
                "Purchase updated",
                "success"
            );

        } else {

            purchases.unshift({

                id:
                    Date.now().toString(),

                supplier,

                date,

                products:
                    productList,

                total,

                paid,

                due,

                note,

                createdAt:
                    now

            });


            showToast(
                "Purchase saved",
                "success"
            );

        }


        savePurchases();

        renderPurchaseList();

        updateSummary();

        closePurchaseModal();

    }



    function setupPurchaseDateFilter() {
        const apply = () => {
            const from = $("#purchaseFromDate")?.value || "";
            const to = $("#purchaseToDate")?.value || "";
            if (from && to && from > to) { alert("From date must be before or equal to To date."); return; }
            const summary = $("#purchaseDateFilterSummary");
            if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
            renderPurchaseList($("#searchInput")?.value || ""); updateSummary();
        };
        $("#purchaseApplyDateFilter")?.addEventListener("click", apply);
        $("#purchaseClearDateFilter")?.addEventListener("click", () => { $("#purchaseFromDate").value = ""; $("#purchaseToDate").value = ""; apply(); });
    }

    function filterPurchasesByDate(list) {
        const from = $("#purchaseFromDate")?.value || ""; const to = $("#purchaseToDate")?.value || "";
        const summary = $("#purchaseDateFilterSummary");
        if (summary) summary.textContent = from || to ? `Filtered: ${from || "earliest"} to ${to || "latest"}` : "All dates";
        return (list || []).filter(item => { const day = String(item.date || item.purchaseDate || item.createdAt || "").slice(0,10); return (!from || (day && day >= from)) && (!to || (day && day <= to)); });
    }

    /* =================================================
       PURCHASE LIST
    ================================================= */

    function renderPurchaseList(
        search = ""
    ) {

        const container =
            $("#purchaseList");

        const empty =
            $("#emptyState");


        if (!container) return;


        const query =
            String(search)
                .trim()
                .toLowerCase();


        const dateFiltered = filterPurchasesByDate(purchases);
        const filtered =
            query
                ? dateFiltered.filter(
                    purchase => {

                        const supplier =
                            String(
                                purchase.supplier || ""
                            ).toLowerCase();


                        const products =
                            Array.isArray(
                                purchase.products
                            )
                                ? purchase.products
                                    .map(
                                        item =>
                                            item.name
                                    )
                                    .join(" ")
                                    .toLowerCase()
                                : "";


                        return (
                            supplier.includes(query) ||
                            products.includes(query) ||
                            String(
                                purchase.date || ""
                            )
                                .toLowerCase()
                                .includes(query)
                        );

                    }
                )
                : dateFiltered;


        $("#purchaseListCount")
            && (
                $("#purchaseListCount")
                    .textContent =
                    `${filtered.length} Record${
                        filtered.length !== 1
                            ? "s"
                            : ""
                    }`
            );


        if (!filtered.length) {

            container.innerHTML = "";

            if (empty) {

                empty.style.display =
                    "flex";

            }

            return;

        }


        if (empty) {

            empty.style.display =
                "none";

        }


        container.innerHTML =
            filtered
                .map(
                    createPurchaseItem
                )
                .join("");

    }


    function createPurchaseItem(
        purchase
    ) {

        const products =
            Array.isArray(
                purchase.products
            )
                ? purchase.products
                : [];


        const due =
            Number(
                purchase.due
            ) || 0;


        return `

            <div
                class="purchase-item"
                data-id="${escapeAttribute(
                    purchase.id
                )}"
            >

                <div class="purchase-item-main">

                    <div class="purchase-icon">

                        <span class="material-icons">
                            shopping_cart
                        </span>

                    </div>


                    <div class="purchase-info">

                        <h3>
                            ${escapeHTML(
                                purchase.supplier ||
                                "Unknown Supplier"
                            )}
                        </h3>

                        <p>
                            ${products.length}
                            product${
                                products.length !== 1
                                    ? "s"
                                    : ""
                            }
                            •
                            ${formatDate(
                                purchase.date
                            )}
                        </p>

                    </div>

                </div>


                <div class="purchase-amount">

                    <strong>
                        ${formatMoney(
                            purchase.total
                        )}
                    </strong>

                    <span>
                        Paid:
                        ${formatMoney(
                            purchase.paid
                        )}
                    </span>

                    <span
                        class="${
                            due > 0
                                ? "purchase-due"
                                : ""
                        }"
                    >
                        ${
                            due > 0
                                ? "Due: " +
                                  formatMoney(due)
                                : "Paid"
                        }
                    </span>

                </div>

            </div>

        `;

    }


    /* =================================================
       DETAILS
    ================================================= */

    function openPurchaseDetails(id) {

        const purchase =
            findPurchase(id);

        if (!purchase) return;


        const modal =
            $("#detailsModal");

        const details =
            $("#purchaseDetails");


        if (!modal || !details) return;


        $("#editPurchaseButton")
            .dataset.id =
            purchase.id;


        $("#deletePurchaseButton")
            .dataset.id =
            purchase.id;


        $("#payDueButton")
            .dataset.id =
            purchase.id;


        const due =
            Number(
                purchase.due
            ) || 0;


        details.innerHTML = `

            <div class="details-top">

                <div class="detail-box">

                    <span>Supplier</span>

                    <strong>
                        ${escapeHTML(
                            purchase.supplier ||
                            "Unknown"
                        )}
                    </strong>

                </div>


                <div class="detail-box">

                    <span>Date</span>

                    <strong>
                        ${formatDate(
                            purchase.date
                        )}
                    </strong>

                </div>

            </div>


            <div class="details-products">

                <div class="details-products-title">
                    Products
                </div>

                ${
                    Array.isArray(
                        purchase.products
                    ) &&
                    purchase.products.length
                        ? purchase.products
                            .map(
                                (item, index) => `

                                    <div
                                        class="detail-product-row"
                                    >

                                        <div>
                                            ${
                                                index + 1
                                            }
                                        </div>

                                        <div
                                            class="product-name"
                                        >
                                            ${escapeHTML(
                                                item.name
                                            )}
                                        </div>

                                        <div
                                            class="product-amount"
                                        >
                                            ${formatMoney(
                                                item.amount
                                            )}
                                        </div>

                                    </div>

                                `
                            )
                            .join("")
                        : `
                            <div class="detail-product-row">
                                <div></div>
                                <div>
                                    No products
                                </div>
                                <div></div>
                            </div>
                        `
                }

            </div>


            <div class="details-summary">

                <div class="summary-row total">

                    <span>Total Purchase</span>

                    <strong>
                        ${formatMoney(
                            purchase.total
                        )}
                    </strong>

                </div>


                <div class="summary-row paid">

                    <span>Paid</span>

                    <strong>
                        ${formatMoney(
                            purchase.paid
                        )}
                    </strong>

                </div>


                <div class="summary-row due">

                    <span>Due</span>

                    <strong>
                        ${formatMoney(
                            due
                        )}
                    </strong>

                </div>

            </div>


            ${
                purchase.note
                    ? `
                        <div class="details-note">

                            <span>Note</span>

                            <p>
                                ${escapeHTML(
                                    purchase.note
                                )}
                            </p>

                        </div>
                    `
                    : ""
            }

        `;


        /* Pay Due button */

        const payButton =
            $("#payDueButton");


        if (payButton) {

            payButton.disabled =
                due <= 0;

            payButton.style.opacity =
                due <= 0
                    ? "0.5"
                    : "1";

        }


        /* IMPORTANT:
           Details modal must be above everything
        */

        modal.classList.add("active");

        modal.style.zIndex =
            "4000";

        document.body.style.overflow =
            "hidden";

    }


    /* =================================================
       EDIT
    ================================================= */

    function editPurchase(id) {

        const purchase =
            findPurchase(id);

        if (!purchase) return;


        closeDetailsModal();

        setTimeout(
            () => openPurchaseModal(
                purchase
            ),
            50
        );

    }


    /* =================================================
       DELETE CONFIRM
    ================================================= */

    function openDeleteConfirm(id) {

        const purchase =
            findPurchase(id);

        if (!purchase) return;


        deletingPurchaseId =
            id;


        /* Close details first */

        $("#detailsModal")
            ?.classList.remove(
                "active"
            );


        const modal =
            $("#deleteModal");

        if (!modal) return;


        /*
           IMPORTANT:
           Put delete confirmation
           ABOVE every purchase modal.
        */

        modal.classList.add(
            "active"
        );

        modal.style.zIndex =
            "10000";


        document.body.style.overflow =
            "hidden";

    }


    /* =================================================
       CLOSE DELETE
    ================================================= */

    function closeDeleteConfirm() {

        const modal =
            $("#deleteModal");

        if (modal) {

            modal.classList.remove(
                "active"
            );

        }


        deletingPurchaseId =
            null;


        restoreBodyScroll();

    }


    /* =================================================
       DELETE
    ================================================= */

    function confirmDeletePurchase() {

        if (!deletingPurchaseId) return;


        const id =
            deletingPurchaseId;


        const oldLength =
            purchases.length;


        purchases =
            purchases.filter(
                purchase =>
                    String(purchase.id) !==
                    String(id)
            );


        if (
            purchases.length ===
            oldLength
        ) {

            closeDeleteConfirm();

            return;

        }


        savePurchases();

        renderPurchaseList();

        updateSummary();

        closeDeleteConfirm();


        showToast(
            "Purchase deleted",
            "success"
        );

    }


    /* =================================================
       PAY DUE
    ================================================= */

    function openPaymentModal() {

        const id =
            $("#payDueButton")
                ?.dataset.id;


        if (!id) return;


        const purchase =
            findPurchase(id);

        if (!purchase) return;


        const due =
            Number(
                purchase.due
            ) || 0;


        if (due <= 0) {

            showToast(
                "No due amount",
                "error"
            );

            return;

        }


        paymentPurchaseId =
            purchase.id;


        /* Close details */

        $("#detailsModal")
            ?.classList.remove(
                "active"
            );


        /* Supplier */

        $("#paymentSupplier")
            && (
                $("#paymentSupplier")
                    .textContent =
                    purchase.supplier ||
                    "-"
            );


        /* Current due */

        $("#paymentCurrentDue")
            && (
                $("#paymentCurrentDue")
                    .textContent =
                    formatMoney(due)
            );


        /* Amount */

        $("#paymentAmount")
            && (
                $("#paymentAmount")
                    .value = ""
            );


        /* Date */

        $("#paymentDate")
            && (
                $("#paymentDate")
                    .value =
                    getToday()
            );


        /* Method */

        $("#paymentMethod")
            && (
                $("#paymentMethod")
                    .value =
                    "Cash"
            );


        /* Note */

        $("#paymentNote")
            && (
                $("#paymentNote")
                    .value = ""
            );


        const modal =
            $("#paymentModal");


        if (!modal) return;


        /*
           IMPORTANT:
           Payment modal ABOVE details/list.
        */

        modal.classList.add(
            "active"
        );

        modal.style.zIndex =
            "9000";


        document.body.style.overflow =
            "hidden";


        setTimeout(
            () => {

                $("#paymentAmount")
                    ?.focus();

            },
            100
        );

    }


    /* =================================================
       CLOSE PAYMENT
    ================================================= */

    function closePaymentModal() {

        const modal =
            $("#paymentModal");

        if (modal) {

            modal.classList.remove(
                "active"
            );

        }


        paymentPurchaseId =
            null;


        restoreBodyScroll();

    }


    /* =================================================
       PAYMENT SUBMIT
    ================================================= */

    function handlePaymentSubmit(
        event
    ) {

        event.preventDefault();


        if (!paymentPurchaseId) {

            return;

        }


        const purchase =
            findPurchase(
                paymentPurchaseId
            );


        if (!purchase) {

            closePaymentModal();

            return;

        }


        const currentDue =
            Number(
                purchase.due
            ) || 0;


        const payment =
            Number(
                $("#paymentAmount")
                    ?.value
            ) || 0;


        const date =
            $("#paymentDate")
                ?.value ||
            getToday();


        const method =
            $("#paymentMethod")
                ?.value ||
            "Cash";


        const note =
            $("#paymentNote")
                ?.value.trim() ||
            "";


        if (payment <= 0) {

            showToast(
                "Enter payment amount",
                "error"
            );

            return;

        }


        if (payment > currentDue) {

            showToast(
                "Payment cannot be greater than due",
                "error"
            );

            return;

        }


        /* ---------------------------------------------
           UPDATE PURCHASE
        --------------------------------------------- */

        purchase.paid =
            (Number(
                purchase.paid
            ) || 0) + payment;


        purchase.due =
            Math.max(
                0,
                currentDue - payment
            );


        purchase.updatedAt =
            new Date().toISOString();


        /* ---------------------------------------------
           PAYMENT HISTORY
        --------------------------------------------- */

        if (
            !Array.isArray(
                purchase.payments
            )
        ) {

            purchase.payments = [];

        }


        purchase.payments.push({

            id:
                Date.now().toString(),

            amount:
                payment,

            date,

            method,

            note,

            createdAt:
                new Date().toISOString()

        });


        savePurchases();

        renderPurchaseList();

        updateSummary();

        closePaymentModal();


        showToast(
            "Due payment saved",
            "success"
        );


        /* Open updated details */

        setTimeout(
            () => {

                openPurchaseDetails(
                    purchase.id
                );

            },
            150
        );

    }


    /* =================================================
       SEARCH
    ================================================= */

    function toggleSearch() {

        const container =
            $("#searchContainer");

        if (!container) return;


        container.classList.toggle(
            "active"
        );


        if (
            container.classList.contains(
                "active"
            )
        ) {

            $("#searchInput")
                ?.focus();

        }

    }


    function closeSearch() {

        const container =
            $("#searchContainer");

        if (container) {

            container.classList.remove(
                "active"
            );

        }


        const input =
            $("#searchInput");

        if (input) {

            input.value = "";

        }


        renderPurchaseList();

    }


    /* =================================================
       SUMMARY
    ================================================= */

    function updateSummary() {
        const summaryPurchases = filterPurchasesByDate(purchases);

        const today =
            getToday();


        const now =
            new Date();


        const currentMonth =
            now.getMonth();


        const currentYear =
            now.getFullYear();


        let todayTotal = 0;

        let monthTotal = 0;

        let yearTotal = 0;

        let total = 0;

        let paid = 0;

        let due = 0;


        summaryPurchases.forEach(
            purchase => {

                const amount =
                    Number(
                        purchase.total
                    ) || 0;


                const purchasePaid =
                    Number(
                        purchase.paid
                    ) || 0;


                const purchaseDue =
                    Number(
                        purchase.due
                    ) || 0;


                total += amount;

                paid += purchasePaid;

                due += purchaseDue;


                const date =
                    new Date(
                        purchase.date
                    );


                if (
                    purchase.date ===
                    today
                ) {

                    todayTotal +=
                        amount;

                }


                if (
                    !Number.isNaN(
                        date.getTime()
                    )
                ) {

                    if (
                        date.getMonth() ===
                            currentMonth &&
                        date.getFullYear() ===
                            currentYear
                    ) {

                        monthTotal +=
                            amount;

                    }


                    if (
                        date.getFullYear() ===
                        currentYear
                    ) {

                        yearTotal +=
                            amount;

                    }

                }

            }
        );


        setText(
            "#todayPurchase",
            formatMoney(todayTotal)
        );


        setText(
            "#monthlyPurchase",
            formatMoney(monthTotal)
        );


        setText(
            "#yearlyPurchase",
            formatMoney(yearTotal)
        );


        setText(
            "#totalPurchase",
            formatMoney(total)
        );


        setText(
            "#totalPaid",
            formatMoney(paid)
        );


        setText(
            "#totalDue",
            formatMoney(due)
        );

    }


    /* =================================================
       HELPERS
    ================================================= */

    function findPurchase(id) {

        return purchases.find(
            purchase =>
                String(purchase.id) ===
                String(id)
        );

    }


    function setText(
        selector,
        value
    ) {

        const element =
            $(selector);

        if (element) {

            element.textContent =
                value;

        }

    }


    function formatMoney(value) {

        const number =
            Number(value) || 0;


        return (
            "৳ " +
            number.toLocaleString(
                "en-BD",
                {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                }
            )
        );

    }


    function formatDate(value) {

        if (!value) return "-";


        const date =
            new Date(value);


        if (
            Number.isNaN(
                date.getTime()
            )
        ) {

            return escapeHTML(
                String(value)
            );

        }


        return date.toLocaleDateString(
            "en-BD",
            {
                day: "2-digit",
                month: "short",
                year: "numeric"
            }
        );

    }


    function getToday() {

        const date =
            new Date();


        const year =
            date.getFullYear();


        const month =
            String(
                date.getMonth() + 1
            ).padStart(2, "0");


        const day =
            String(
                date.getDate()
            ).padStart(2, "0");


        return `${year}-${month}-${day}`;

    }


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


    function escapeAttribute(value) {

        return escapeHTML(value);

    }


    /* =================================================
       TOAST
    ================================================= */

    function showToast(
        message,
        type = "success"
    ) {

        const toast =
            $("#purchaseToast");


        const messageElement =
            $("#purchaseToastMessage");


        if (!toast) return;


        if (messageElement) {

            messageElement.textContent =
                message;

        }


        const icon =
            toast.querySelector(
                ".material-icons"
            );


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
            toast._timer
        );


        toast._timer =
            setTimeout(
                () => {

                    toast.classList.remove(
                        "show"
                    );

                },
                2500
            );

    }


    /* =================================================
       GLOBAL API
    ================================================= */

    window.JRPurchase = {

        openPurchaseModal,

        closeAllModals,

        addProductRow,

        calculatePurchaseTotal,

        renderPurchaseList,

        openPurchaseDetails,

        editPurchase,

        openDeleteConfirm,

        closeDeleteConfirm,

        confirmDeletePurchase,

        openPaymentModal,

        closePaymentModal,

        showToast

    };

})();