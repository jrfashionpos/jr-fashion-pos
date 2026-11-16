/* =====================================================
   JR POS
   INVOICE SETTINGS.JS
   FINAL VERSION

   Features:
   ✔ Invoice Prefix
   ✔ Starting Number
   ✔ Automatic Running Number
   ✔ Next Invoice Preview
   ✔ Footer Message
   ✔ LocalStorage
   ✔ Connected with Invoice
===================================================== */

"use strict";


/* =====================================================
   STORAGE KEY
===================================================== */

const INVOICE_SETTINGS_KEY =
    "jrInvoiceSettings";


/* =====================================================
   ELEMENTS
===================================================== */

const invoicePrefix =
    document.getElementById(
        "invoicePrefix"
    );


const invoiceStartNumber =
    document.getElementById(
        "invoiceStartNumber"
    );


const invoiceNumberPreview =
    document.getElementById(
        "invoiceNumberPreview"
    );


const footerMessage =
    document.getElementById(
        "footerMessage"
    );


const saveInvoiceSettings =
    document.getElementById(
        "saveInvoiceSettings"
    );


/* =====================================================
   DEFAULT SETTINGS
===================================================== */

const DEFAULT_SETTINGS = {

    prefix: "INV-",

    startNumber: 1,

    nextNumber: 1,

    footerMessage:
        "Thank you for shopping with us."

};


/* =====================================================
   GET SETTINGS
===================================================== */

function getInvoiceSettings() {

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
            JSON.parse(saved);


        return {

            ...DEFAULT_SETTINGS,

            ...data

        };

    }

    catch (error) {

        console.error(
            "JR POS Invoice Settings Error:",
            error
        );


        return {
            ...DEFAULT_SETTINGS
        };

    }

}


/* =====================================================
   SAVE SETTINGS
===================================================== */

function saveSettings(settings) {

    localStorage.setItem(

        INVOICE_SETTINGS_KEY,

        JSON.stringify(settings)

    );

}


/* =====================================================
   FORMAT INVOICE NUMBER
===================================================== */

function formatInvoiceNumber(
    prefix,
    number
) {

    const safePrefix =
        String(prefix || "INV-");


    const safeNumber =
        Math.max(
            1,
            Number(number) || 1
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
   UPDATE PREVIEW
===================================================== */

function updatePreview() {

    if (!invoiceNumberPreview) {

        return;

    }


    const prefix =
        invoicePrefix
            ? invoicePrefix.value.trim()
            : "INV-";


    const number =
        invoiceStartNumber
            ? Number(
                invoiceStartNumber.value
            )
            : 1;


    invoiceNumberPreview.textContent =

        formatInvoiceNumber(
            prefix || "INV-",
            number || 1
        );

}


/* =====================================================
   LOAD SETTINGS
===================================================== */

function loadSettings() {

    const settings =
        getInvoiceSettings();


    if (invoicePrefix) {

        invoicePrefix.value =
            settings.prefix ||
            "INV-";

    }


    if (invoiceStartNumber) {

        /*
           প্রথমবার Start Number
           না থাকলে 1
        */

        invoiceStartNumber.value =
            Number(
                settings.startNumber ||
                settings.nextNumber ||
                1
            );

    }


    if (footerMessage) {

        footerMessage.value =
            settings.footerMessage ||
            "Thank you for shopping with us.";

    }


    updatePreview();

}


/* =====================================================
   SAVE BUTTON
===================================================== */

function handleSave() {

    const oldSettings =
        getInvoiceSettings();


    const prefix =
        invoicePrefix
            ? invoicePrefix.value.trim()
            : "INV-";


    let startNumber =
        invoiceStartNumber
            ? Number(
                invoiceStartNumber.value
            )
            : 1;


    const footer =
        footerMessage
            ? footerMessage.value.trim()
            : "";


    /* VALIDATE NUMBER */

    if (
        !Number.isFinite(startNumber) ||
        startNumber < 1
    ) {

        startNumber = 1;

    }


    startNumber =
        Math.floor(startNumber);


    /* =================================================
       IMPORTANT

       Existing running number যদি থাকে,
       শুধু Starting Number change করলে
       running number reset করা হবে না।

       নতুন setup হলে startNumber ব্যবহার করবে।
    ================================================== */

    let nextNumber;


    if (
        oldSettings &&
        Number(oldSettings.nextNumber) > 0
    ) {

        /*
           Existing invoice numbering
           already started.
        */

        nextNumber =
            Number(
                oldSettings.nextNumber
            );

    }

    else {

        nextNumber =
            startNumber;

    }


    const settings = {

        prefix:
            prefix || "INV-",

        startNumber:
            startNumber,

        nextNumber:
            nextNumber,

        footerMessage:
            footer ||
            "Thank you for shopping with us."

    };


    saveSettings(
        settings
    );


    updatePreview();


    showMessage(
        "Invoice settings saved successfully."
    );

}


/* =====================================================
   SHOW MESSAGE
===================================================== */

function showMessage(message) {

    /*
       Simple browser message
       without extra HTML
    */

    alert(message);

}


/* =====================================================
   INPUT EVENTS
===================================================== */

if (invoicePrefix) {

    invoicePrefix.addEventListener(
        "input",
        updatePreview
    );

}


if (invoiceStartNumber) {

    invoiceStartNumber.addEventListener(
        "input",
        updatePreview
    );

}


if (saveInvoiceSettings) {

    saveInvoiceSettings.addEventListener(
        "click",
        handleSave
    );

}


/* =====================================================
   GET NEXT INVOICE NUMBER

   অন্য JS file থেকেও ব্যবহার করা যাবে।

   Example:

   const invoiceNo =
       getNextInvoiceNumber();

===================================================== */

function getNextInvoiceNumber() {

    const settings =
        getInvoiceSettings();


    const number =
        Math.max(
            1,
            Number(
                settings.nextNumber ||
                settings.startNumber ||
                1
            )
        );


    return formatInvoiceNumber(

        settings.prefix,

        number

    );

}


/* =====================================================
   CONSUME / CREATE NEXT INVOICE NUMBER

   Sale save করার সময় এই function
   call করতে হবে।

   Example:

   const invoiceNo =
       createNextInvoiceNumber();

===================================================== */

function createNextInvoiceNumber() {

    const settings =
        getInvoiceSettings();


    const currentNumber =
        Math.max(
            1,
            Number(
                settings.nextNumber ||
                settings.startNumber ||
                1
            )
        );


    const invoiceNumber =
        formatInvoiceNumber(

            settings.prefix,

            currentNumber

        );


    /*
       Next invoice number increase
    */

    settings.nextNumber =
        currentNumber + 1;


    saveSettings(
        settings
    );


    return invoiceNumber;

}


/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    function () {

        loadSettings();

    }
);
