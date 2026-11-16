/* =========================================================
   JR POS — CANONICAL CUSTOMER DUE CORE
   ONE SOURCE OF TRUTH FOR ALL DUE SCREENS

   Canonical rule:
   Opening Due + Due Sales - Due Collections = Current Due

   Customer identity for the due ledger:
   1) normalized mobile/phone
   2) normalized name when phone is unavailable

   IMPORTANT:
   CurrentDue/TotalDue stored on customer records are only cached
   display values. Sales and collections are the source of truth.
========================================================= */
"use strict";

window.JRDueCore = (() => {
    const CUSTOMER_KEY = "jrCustomers";
    const SALES_KEY = "jrSales";
    const COLLECTION_KEY = "jrDuePayments";

    const num = v => {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
    };

    function normalizeName(v) {
        return String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    }

    function normalizePhone(v) {
        let s = String(v ?? "").trim().replace(/[^\d+]/g, "");
        if (s.startsWith("+880")) s = "0" + s.slice(4);
        else if (s.startsWith("8801")) s = "0" + s.slice(3);
        return s;
    }

    function customerPhone(c) {
        return normalizePhone(c?.mobile || c?.phone || "");
    }

    function customerName(c) {
        return normalizeName(c?.name || "");
    }

    function customerKey(cOrName, phone) {
        if (cOrName && typeof cOrName === "object") {
            phone = cOrName?.mobile || cOrName?.phone || "";
            cOrName = cOrName?.name || "";
        }
        const p = normalizePhone(phone);
        if (p) return `phone:${p}`;
        const n = normalizeName(cOrName);
        return `name:${n || "customer"}`;
    }

    function saleCustomer(sale) {
        return sale && sale.customer && typeof sale.customer === "object" ? sale.customer : {};
    }

    function getCustomers() {
        try {
            const x = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "[]");
            return Array.isArray(x) ? x : [];
        } catch (_) { return []; }
    }

    function getSales() {
        try {
            const x = JSON.parse(localStorage.getItem(SALES_KEY) || "[]");
            return Array.isArray(x) ? x : [];
        } catch (_) { return []; }
    }

    function getCollections() {
        try {
            const x = JSON.parse(localStorage.getItem(COLLECTION_KEY) || "[]");
            return Array.isArray(x) ? x : [];
        } catch (_) { return []; }
    }

    function saleDue(sale) {
        return Math.max(0, num(sale?.dueAmount ?? sale?.due));
    }

    function paymentAmount(payment) {
        return Math.max(0, num(
            payment?.amount ?? payment?.paidAmount ?? payment?.paymentAmount ?? payment?.value
        ));
    }

    function getPaymentCustomerId(payment) {
        return payment?.customerId != null && payment.customerId !== ""
            ? String(payment.customerId) : "";
    }

    function getPaymentPhone(payment) {
        const c = payment?.customer && typeof payment.customer === "object" ? payment.customer : {};
        return normalizePhone(c.mobile || c.phone || payment?.mobile || payment?.phone || "");
    }

    function getPaymentName(payment) {
        const c = payment?.customer && typeof payment.customer === "object" ? payment.customer : {};
        return normalizeName(c.name || payment?.name || payment?.customerName || "");
    }

    function saleBelongsToCustomer(sale, customer) {
        if (!sale || !customer) return false;
        const cid = customer?.id != null && customer.id !== "" ? String(customer.id) : "";
        const sc = saleCustomer(sale);
        if (cid && sale.customerId != null && sale.customerId !== "" && String(sale.customerId) === cid) return true;
        if (cid && sc.id != null && sc.id !== "" && String(sc.id) === cid) return true;
        const cp = customerPhone(customer), sp = customerPhone(sc);
        if (cp && sp && cp === sp) return true;
        const cn = customerName(customer), sn = customerName(sc);
        if (cn && sn && cn === sn) return true;
        if (typeof sale.customer === "string" && normalizeName(sale.customer) === cn) return true;
        if (sale.customerName && normalizeName(sale.customerName) === cn) return true;
        return false;
    }

    function paymentBelongsToCustomer(payment, customer) {
        if (!payment || !customer) return false;
        const cid = customer?.id != null && customer.id !== "" ? String(customer.id) : "";
        if (cid && getPaymentCustomerId(payment) === cid) return true;
        const pc = payment?.customer && typeof payment.customer === "object" ? payment.customer : {};
        if (cid && pc.id != null && pc.id !== "" && String(pc.id) === cid) return true;
        const cp = customerPhone(customer), pp = getPaymentPhone(payment);
        if (cp && pp && cp === pp) return true;
        const cn = customerName(customer), pn = getPaymentName(payment);
        return !!(cn && pn && cn === pn);
    }

    /* ---------------------------------------------------------
       CANONICAL BUCKETS
       This mirrors the Due List identity rule so all screens use
       exactly the same customer ledger.
    --------------------------------------------------------- */
    function buildCanonicalBuckets(customers = getCustomers(), sales = getSales(), collections = getCollections()) {
        const map = new Map();

        // Last customer record for the same phone/name supplies the
        // display identity/openingDue, matching the existing Due List.
        (Array.isArray(customers) ? customers : []).forEach(c => {
            const key = customerKey(c);
            map.set(key, {
                key,
                id: c?.id ?? null,
                name: String(c?.name || "Customer").trim(),
                phone: String(c?.mobile || c?.phone || "").trim(),
                address: c?.address || "",
                openingDue: Math.max(0, num(c?.openingDue ?? c?.openingBalance)),
                dueSales: 0,
                collected: 0,
                totalSales: 0,
                sales: [],
                collections: []
            });
        });

        (Array.isArray(sales) ? sales : []).forEach(sale => {
            const due = saleDue(sale);
            if (due <= 0) return;
            const sc = saleCustomer(sale);
            const key = customerKey(sc);
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    id: sc?.id ?? null,
                    name: String(sc?.name || "Customer").trim(),
                    phone: String(sc?.mobile || sc?.phone || "").trim(),
                    address: sc?.address || "",
                    openingDue: 0,
                    dueSales: 0,
                    collected: 0,
                    totalSales: 0,
                    sales: [],
                    collections: []
                });
            }
            const b = map.get(key);
            b.dueSales += due;
            b.totalSales += num(sale?.grandTotal);
            b.sales.push(sale);
        });

        (Array.isArray(collections) ? collections : []).forEach(payment => {
            const amount = paymentAmount(payment);
            if (amount <= 0) return;

            let target = null;
            const pid = getPaymentCustomerId(payment);
            if (pid) {
                for (const b of map.values()) {
                    if (b.id != null && String(b.id) === pid) { target = b; break; }
                }
            }
            if (!target) {
                const pp = getPaymentPhone(payment);
                if (pp) {
                    for (const b of map.values()) {
                        if (normalizePhone(b.phone) === pp) { target = b; break; }
                    }
                }
            }
            if (!target) {
                const pn = getPaymentName(payment);
                if (pn) {
                    for (const b of map.values()) {
                        if (normalizeName(b.name) === pn) { target = b; break; }
                    }
                }
            }
            if (target) {
                target.collected += amount;
                target.collections.push(payment);
            }
        });

        for (const b of map.values()) {
            b.currentDue = Math.max(0, b.openingDue + b.dueSales - b.collected);
            // Compatibility with existing Due List renderer.
            b.dueSalesValue = b.dueSales;
            b.saleOutstanding = b.dueSales;
        }
        return map;
    }

    function getCanonicalSnapshot(customers, sales, collections) {
        const map = buildCanonicalBuckets(customers, sales, collections);
        let totalCurrentDue = 0, totalDueSales = 0, totalCollected = 0;
        const buckets = [];
        for (const b of map.values()) {
            totalCurrentDue += b.currentDue;
            totalDueSales += b.dueSales;
            totalCollected += b.collected;
            buckets.push(b);
        }
        return { map, buckets, totalCurrentDue, totalDueSales, totalCollected };
    }

    function calculateCustomerDue(customer, sales = getSales(), collections = getCollections()) {
        const key = customerKey(customer);
        const snapshot = getCanonicalSnapshot(getCustomers(), sales, collections);
        return snapshot.map.get(key)?.currentDue ?? 0;
    }

    function getCustomerCurrentDue(customer, customers = getCustomers(), sales = getSales(), collections = getCollections()) {
        const key = customerKey(customer);
        const snapshot = getCanonicalSnapshot(customers, sales, collections);
        return snapshot.map.get(key)?.currentDue ?? 0;
    }

    function getTotalCurrentDue(customers = getCustomers(), sales = getSales(), collections = getCollections()) {
        return getCanonicalSnapshot(customers, sales, collections).totalCurrentDue;
    }

    function syncStoredCustomerDue() {
        const customers = getCustomers();
        if (!customers.length) return customers;
        const sales = getSales(), collections = getCollections();
        const snapshot = getCanonicalSnapshot(customers, sales, collections);
        customers.forEach(c => {
            const due = snapshot.map.get(customerKey(c))?.currentDue ?? 0;
            c.currentDue = due;
            c.totalDue = due;
        });
        localStorage.setItem(CUSTOMER_KEY, JSON.stringify(customers));
        return customers;
    }

    return {
        normalizeName,
        normalizePhone,
        customerKey,
        saleBelongsToCustomer,
        paymentBelongsToCustomer,
        calculateCustomerDue,
        getCustomerCurrentDue,
        getTotalCurrentDue,
        getCanonicalSnapshot,
        buildCanonicalBuckets,
        syncStoredCustomerDue,
        getCustomers,
        getSales,
        getCollections
    };
})();
