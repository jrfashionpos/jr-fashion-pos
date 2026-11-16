/* =====================================================
   JR POS
   SHOP SETTINGS.JS
   FINAL VERSION

   Features:
   ✔ Shop Name
   ✔ Shop Slogan
   ✔ Phone Number
   ✔ Shop Address
   ✔ Shop Logo
   ✔ LocalStorage
   ✔ Auto Load Saved Data
   ✔ Logo Preview
===================================================== */

"use strict";


/* =====================================================
   STORAGE KEY
===================================================== */

const SHOP_SETTINGS_KEY = "jrShopSettings";


/* =====================================================
   ELEMENTS
===================================================== */

const shopNameInput =
    document.getElementById("shopName");

const shopSloganInput =
    document.getElementById("shopSlogan");

const shopPhoneInput =
    document.getElementById("shopPhone");

const shopAddressInput =
    document.getElementById("shopAddress");

const shopLogoInput =
    document.getElementById("shopLogo");

const shopLogoPreview =
    document.getElementById("shopLogoPreview");

const logoPlaceholder =
    document.getElementById("logoPlaceholder");

const saveShopSettingsBtn =
    document.getElementById("saveShopSettings");


/* =====================================================
   DEFAULT SETTINGS
===================================================== */

const DEFAULT_SHOP_SETTINGS = {

    shopName: "JR Fashion",

    shopSlogan: "",

    shopPhone: "",

    shopAddress: "",

    shopLogo: ""

};


/* =====================================================
   LOAD SETTINGS
===================================================== */

function loadShopSettings() {

    let settings = {};

    try {

        const savedSettings =
            localStorage.getItem(SHOP_SETTINGS_KEY);

        if (savedSettings) {

            settings = JSON.parse(savedSettings);

        }

    } catch (error) {

        console.error(
            "Failed to load shop settings:",
            error
        );

    }


    const finalSettings = {

        ...DEFAULT_SHOP_SETTINGS,

        ...settings

    };


    /* =========================
       INPUT VALUES
    ========================== */

    if (shopNameInput) {

        shopNameInput.value =
            finalSettings.shopName;

    }


    if (shopSloganInput) {

        shopSloganInput.value =
            finalSettings.shopSlogan;

    }


    if (shopPhoneInput) {

        shopPhoneInput.value =
            finalSettings.shopPhone;

    }


    if (shopAddressInput) {

        shopAddressInput.value =
            finalSettings.shopAddress;

    }


    /* =========================
       LOGO
    ========================== */

    if (finalSettings.shopLogo) {

        showLogo(finalSettings.shopLogo);

    } else {

        showDefaultLogo();

    }

}


/* =====================================================
   SAVE SETTINGS
===================================================== */

function saveShopSettings() {

    const shopName =
        shopNameInput
            ? shopNameInput.value.trim()
            : "";

    const shopSlogan =
        shopSloganInput
            ? shopSloganInput.value.trim()
            : "";

    const shopPhone =
        shopPhoneInput
            ? shopPhoneInput.value.trim()
            : "";

    const shopAddress =
        shopAddressInput
            ? shopAddressInput.value.trim()
            : "";


    /* =========================
       GET OLD LOGO
    ========================== */

    let oldSettings = {};

    try {

        const savedSettings =
            localStorage.getItem(SHOP_SETTINGS_KEY);

        if (savedSettings) {

            oldSettings =
                JSON.parse(savedSettings);

        }

    } catch (error) {

        console.error(
            "Failed to read old settings:",
            error
        );

    }


    /* =========================
       NEW SETTINGS
    ========================== */

    const settings = {

        ...oldSettings,

        shopName:
            shopName || "JR Fashion",

        shopSlogan:
            shopSlogan,

        shopPhone:
            shopPhone,

        shopAddress:
            shopAddress,

        shopLogo:
            oldSettings.shopLogo || ""

    };


    /* =========================
       SAVE
    ========================== */

    try {

        localStorage.setItem(
            SHOP_SETTINGS_KEY,
            JSON.stringify(settings)
        );


        alert(
            "Shop settings saved successfully."
        );


    } catch (error) {

        console.error(
            "Failed to save shop settings:",
            error
        );


        alert(
            "Unable to save shop settings."
        );

    }

}


/* =====================================================
   LOGO UPLOAD
===================================================== */

function handleLogoUpload(event) {

    const file =
        event.target.files[0];

    if (!file) {

        return;

    }


    /* =========================
       CHECK IMAGE
    ========================== */

    if (!file.type.startsWith("image/")) {

        alert(
            "Please select a valid image."
        );

        return;

    }


    const reader =
        new FileReader();


    reader.onload = function (e) {

        const logoData =
            e.target.result;


        /* =========================
           SHOW PREVIEW
        ========================== */

        showLogo(logoData);


        /* =========================
           SAVE LOGO
        ========================== */

        let settings = {};

        try {

            const savedSettings =
                localStorage.getItem(
                    SHOP_SETTINGS_KEY
                );

            if (savedSettings) {

                settings =
                    JSON.parse(savedSettings);

            }

        } catch (error) {

            console.error(
                "Failed to load settings:",
                error
            );

        }


        settings.shopLogo =
            logoData;


        try {

            localStorage.setItem(
                SHOP_SETTINGS_KEY,
                JSON.stringify(settings)
            );

        } catch (error) {

            console.error(
                "Failed to save logo:",
                error
            );

            alert(
                "Logo could not be saved."
            );

        }

    };


    reader.readAsDataURL(file);

}


/* =====================================================
   SHOW LOGO
===================================================== */

function showLogo(logoData) {

    if (!shopLogoPreview) {

        return;

    }


    shopLogoPreview.src =
        logoData;

    shopLogoPreview.style.display =
        "block";


    if (logoPlaceholder) {

        logoPlaceholder.style.display =
            "none";

    }

}


/* =====================================================
   SHOW DEFAULT LOGO
===================================================== */

function showDefaultLogo() {

    if (shopLogoPreview) {

        shopLogoPreview.src =
            "Asset/Logo.png";

        shopLogoPreview.style.display =
            "block";

    }


    if (logoPlaceholder) {

        logoPlaceholder.style.display =
            "none";

    }

}


/* =====================================================
   SAVE BUTTON
===================================================== */

if (saveShopSettingsBtn) {

    saveShopSettingsBtn.addEventListener(
        "click",
        saveShopSettings
    );

}


/* =====================================================
   LOGO CHANGE
===================================================== */

if (shopLogoInput) {

    shopLogoInput.addEventListener(
        "change",
        handleLogoUpload
    );

}


/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    loadShopSettings
);