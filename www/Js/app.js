"use strict";

/* =====================================================
   JR POS
   APP.JS
   CLEAN FINAL VERSION

   index.html
   ├── Splash Screen
   ├── Dynamic Shop Logo
   ├── Dynamic Login Logo
   ├── PIN Login
   └── Dashboard Redirect
===================================================== */


/* =====================================================
   STORAGE KEYS
===================================================== */

const SHOP_SETTINGS_KEY = "jrShopSettings";
const PIN_SETTINGS_KEY = "jrPinSettings";
const LOGIN_KEY = "jrPOSLoggedIn";


/* =====================================================
   PAGE PATHS

   IMPORTANT:
   index.html = ROOT
   dashboard.html = Pages/
===================================================== */

const DASHBOARD_PAGE = "Pages/dashboard.html";
const PIN_SETTINGS_PAGE = "Pages/pin-settings.html";


/* =====================================================
   DEFAULT ASSETS

   IMPORTANT:
   These paths are from index.html
===================================================== */

const DEFAULT_LOGO = "Assets/logo.png";


/* =====================================================
   VARIABLES
===================================================== */

let enteredPin = "";


/* =====================================================
   GET SHOP SETTINGS
===================================================== */

function getShopSettings() {

    try {

        const saved =
            localStorage.getItem(SHOP_SETTINGS_KEY);

        if (!saved) {
            return {};
        }

        const settings =
            JSON.parse(saved);

        if (
            !settings ||
            typeof settings !== "object"
        ) {
            return {};
        }

        return settings;

    } catch (error) {

        console.error(
            "JR POS Shop Settings Error:",
            error
        );

        return {};
    }
}


/* =====================================================
   GET PIN SETTINGS
===================================================== */

function getSavedPinSettings() {

    try {

        const saved =
            localStorage.getItem(PIN_SETTINGS_KEY);

        if (!saved) {
            return null;
        }

        const settings =
            JSON.parse(saved);

        if (
            !settings ||
            typeof settings !== "object"
        ) {
            return null;
        }

        return settings;

    } catch (error) {

        console.error(
            "JR POS PIN Settings Error:",
            error
        );

        return null;
    }
}


/* =====================================================
   CHECK SAVED PIN
===================================================== */

function hasSavedPin() {

    const settings =
        getSavedPinSettings();

    if (!settings) {
        return false;
    }

    return window.JRPin
        ? window.JRPin.has(settings)
        : /^\d{4,6}$/.test(String(settings.pin || ""));
}


/* =====================================================
   CHECK PIN ENABLED
===================================================== */

function isPinEnabled() {

    const settings =
        getSavedPinSettings();

    if (!settings) {
        return false;
    }

    if (!hasSavedPin()) {
        return false;
    }

    return settings.enabled === true;
}


/* =====================================================
   LOAD SPLASH SETTINGS
===================================================== */

function loadSplashSettings() {

    const logoElement =
        document.getElementById(
            "splashShopLogo"
        );

    const nameElement =
        document.getElementById(
            "splashShopName"
        );

    const sloganElement =
        document.getElementById(
            "splashShopSlogan"
        );


    const settings =
        getShopSettings();


    /* =========================
       SHOP NAME
    ========================== */

    if (nameElement) {

        nameElement.textContent =
            settings.shopName ||
            "JR POS";

    }


    /* =========================
       SHOP SLOGAN
    ========================== */

    if (sloganElement) {

        sloganElement.textContent =
            settings.shopSlogan ||
            "Shop Dashboard";

    }


    /* =========================
       SHOP LOGO
    ========================== */

    if (logoElement) {

        const logo =
            settings.shopLogo ||
            DEFAULT_LOGO;

        logoElement.src = logo;

        logoElement.onerror =
            function () {

                this.onerror = null;

                this.src =
                    DEFAULT_LOGO;

            };
    }
}


/* =====================================================
   LOAD LOGIN LOGO
===================================================== */

function loadLoginLogo() {

    const loginLogo =
        document.getElementById(
            "loginShopLogo"
        );


    if (!loginLogo) {
        return;
    }


    const settings =
        getShopSettings();


    const logo =
        settings.shopLogo ||
        DEFAULT_LOGO;


    loginLogo.src = logo;


    loginLogo.onerror =
        function () {

            this.onerror = null;

            this.src =
                DEFAULT_LOGO;

        };
}


/* =====================================================
   LOAD LOGIN SHOP NAME
   OPTIONAL

   Works if index.html contains:

   id="loginShopName"
===================================================== */

function loadLoginShopInfo() {

    const settings =
        getShopSettings();


    const nameElement =
        document.getElementById(
            "loginShopName"
        );


    const sloganElement =
        document.getElementById(
            "loginShopSlogan"
        );


    if (nameElement) {

        nameElement.textContent =
            settings.shopName ||
            "JR POS";

    }


    if (sloganElement) {

        sloganElement.textContent =
            settings.shopSlogan ||
            "Shop Dashboard";

    }
}


/* =====================================================
   LOAD ALL SHOP UI SETTINGS
===================================================== */

function loadShopUI() {

    loadSplashSettings();

    loadLoginLogo();

    loadLoginShopInfo();
}


/* =====================================================
   UPDATE PIN DISPLAY
===================================================== */

function updatePinDisplay() {

    const dots =
        document.querySelectorAll(
            ".pin-dot"
        );


    dots.forEach(
        function (dot, index) {

            if (
                index <
                enteredPin.length
            ) {

                dot.classList.add(
                    "filled"
                );

            } else {

                dot.classList.remove(
                    "filled"
                );
            }
        }
    );
}


/* =====================================================
   CLEAR PIN ERROR
===================================================== */

function clearPinError() {

    const error =
        document.getElementById(
            "pinError"
        );


    if (error) {

        error.textContent = "";

    }
}


/* =====================================================
   ENTER PIN
===================================================== */

function enterPin(number) {

    number =
        String(number);


    if (!/^[0-9]$/.test(number)) {
        return;
    }


    if (enteredPin.length >= 6) {
        return;
    }


    enteredPin += number;


    updatePinDisplay();

    clearPinError();
}


/* =====================================================
   DELETE PIN
===================================================== */

function deletePin() {

    if (enteredPin.length === 0) {
        return;
    }


    enteredPin =
        enteredPin.slice(0, -1);


    updatePinDisplay();

    clearPinError();
}


/* =====================================================
   LOGIN WITH PIN
===================================================== */

function loginWithPin() {

    const error =
        document.getElementById(
            "pinError"
        );


    /* =========================
       CHECK PIN LENGTH
    ========================== */

    if (
        enteredPin.length < 4 ||
        enteredPin.length > 6
    ) {

        if (error) {

            error.textContent =
                "Please enter your 4-6 digit PIN.";

        }

        return;
    }


    /* =========================
       GET SETTINGS
    ========================== */

    const settings =
        getSavedPinSettings();


    /* =========================
       NO PIN
    ========================== */

    if (
        !settings ||
        !hasSavedPin()
    ) {

        window.location.href =
            PIN_SETTINGS_PAGE;

        return;
    }


    /* =========================
       PIN DISABLED
    ========================== */

    if (
        settings.enabled !== true
    ) {

        if (error) {

            error.textContent =
                "PIN protection is disabled.";

        }

        return;
    }


    /* =========================
       VERIFY PIN
    ========================== */

    const pinOk =
        window.JRPin
            ? window.JRPin.verify(enteredPin, settings)
            : enteredPin === String(settings.pin);


    if (pinOk) {

        /* =====================
           LOGIN SUCCESS
        ====================== */

        localStorage.setItem(
            LOGIN_KEY,
            "true"
        );


        if (error) {

            error.textContent = "";

        }


        /*
           IMPORTANT:
           index.html is ROOT.
           dashboard.html is inside Pages.
        */

        window.location.href =
            DASHBOARD_PAGE;


        return;
    }


    /* =========================
       WRONG PIN
    ========================== */

    if (error) {

        error.textContent =
            "Wrong PIN. Please try again.";

    }


    /* =========================
       SHAKE EFFECT
    ========================== */

    const display =
        document.getElementById(
            "pinDisplay"
        );


    if (display) {

        display.classList.add(
            "pin-shake"
        );


        setTimeout(
            function () {

                display.classList.remove(
                    "pin-shake"
                );

            },
            400
        );
    }


    /* =========================
       RESET ENTERED PIN
    ========================== */

    enteredPin = "";

    updatePinDisplay();
}


/* =====================================================
   CHECK LOGIN
===================================================== */

function checkLogin() {

    return (
        localStorage.getItem(
            LOGIN_KEY
        ) === "true"
    );
}


/* =====================================================
   REQUIRE LOGIN
   Use this on protected Pages/
===================================================== */

function requireLogin() {

    if (!checkLogin()) {

        /*
           Current page is inside Pages/
           So go back to root index.html.
        */

        window.location.href =
            "../index.html";

        return false;
    }


    return true;
}


/* =====================================================
   LOGOUT
===================================================== */

function logout() {

    localStorage.removeItem(
        LOGIN_KEY
    );


    window.location.href =
        "../index.html";
}


/* =====================================================
   RESET LOGIN
===================================================== */

function resetLogin() {

    localStorage.removeItem(
        LOGIN_KEY
    );


    enteredPin = "";


    updatePinDisplay();

    clearPinError();
}


/* =====================================================
   GO BACK
===================================================== */

function goBack() {

    window.history.back();
}


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    function () {


        /* =========================
           ELEMENTS
        ========================== */

        const splashScreen =
            document.getElementById(
                "splashScreen"
            );


        const loginScreen =
            document.getElementById(
                "loginScreen"
            );


        /* =========================
           LOAD DYNAMIC SHOP UI
        ========================== */

        loadShopUI();


        /* =========================
           HIDE LOGIN
        ========================== */

        if (loginScreen) {

            loginScreen.style.display =
                "none";
        }


        /* =========================
           SHOW SPLASH
        ========================== */

        if (splashScreen) {

            splashScreen.style.display =
                "flex";
        }


        /* =========================
           SPLASH DELAY
        ========================== */

        setTimeout(
            function () {


                /* =====================
                   SUPABASE ACCOUNT LOGIN
                   (শুধু প্রথমবার / সেশন না থাকলে)
                ====================== */

                if (
                    window.JROnlineSync &&
                    window.JROnlineSync.auth &&
                    window.JROnlineSync.auth.needsLogin()
                ) {

                    showCloudLogin();

                    return;
                }


                /* =====================
                   CHECK PIN
                ====================== */

                const pinExists =
                    hasSavedPin();


                /* =====================
                   FIRST TIME USER
                ====================== */

                if (!pinExists) {

                    window.location.href =
                        PIN_SETTINGS_PAGE;

                    return;
                }


                /* =====================
                   SHOW LOGIN
                ====================== */

                if (splashScreen) {

                    splashScreen.style.display =
                        "none";
                }


                if (loginScreen) {

                    loginScreen.style.display =
                        "flex";
                }


                /* =====================
                   RESET PIN
                ====================== */

                enteredPin = "";


                updatePinDisplay();

                clearPinError();


                /* =====================
                   RELOAD DYNAMIC LOGO
                ====================== */

                loadLoginLogo();

                loadLoginShopInfo();


            },
            2500
        );
    }
);


/* =====================================================
   SUPABASE ACCOUNT LOGIN
   প্রথমবার ইমেইল + পাসওয়ার্ড; সফল হলে পেজ রিলোড হয়,
   Supabase থেকে ডাটা (PIN সহ) আসে, তারপর PIN স্ক্রিন।
===================================================== */

function showCloudLogin() {

    const splash = document.getElementById("splashScreen");
    const cloud = document.getElementById("cloudLoginScreen");
    const form = document.getElementById("cloudLoginForm");
    const toggle = document.getElementById("cloudPassToggle");
    const pass = document.getElementById("cloudPassword");
    const email = document.getElementById("cloudEmail");

    if (splash) splash.style.display = "none";
    if (cloud) cloud.style.display = "flex";

    if (form && !form.__jrBound) {

        form.__jrBound = true;

        form.addEventListener("submit", function (e) {
            e.preventDefault();
            submitCloudLogin();
        });
    }

    if (toggle && pass && !toggle.__jrBound) {

        toggle.__jrBound = true;

        toggle.addEventListener("click", function () {
            const show = pass.type === "password";
            pass.type = show ? "text" : "password";
            toggle.textContent = show ? "লুকান" : "দেখান";
        });
    }

    if (email) email.focus();
}


async function submitCloudLogin() {

    const email = document.getElementById("cloudEmail");
    const pass = document.getElementById("cloudPassword");
    const error = document.getElementById("cloudLoginError");
    const button = document.getElementById("cloudLoginButton");

    if (error) error.textContent = "";

    const emailValue = email ? email.value.trim() : "";
    const passValue = pass ? pass.value : "";

    if (!emailValue || !passValue) {

        if (error) error.textContent = "ইমেইল ও পাসওয়ার্ড দিন।";

        return;
    }

    if (button) {
        button.disabled = true;
        button.textContent = "লগইন হচ্ছে...";
    }

    try {

        await window.JROnlineSync.auth.signIn(emailValue, passValue);

        if (button) button.textContent = "ডাটা লোড হচ্ছে...";

        /* রিলোডে online-sync সেশন নিয়ে Supabase থেকে ডাটা আনবে */
        window.location.reload();

    } catch (err) {

        if (error) {
            error.textContent =
                (err && err.message) || "লগইন ব্যর্থ হয়েছে।";
        }

        if (button) {
            button.disabled = false;
            button.textContent = "লগইন";
        }
    }
}

window.submitCloudLogin = submitCloudLogin;


/* =====================================================
   STORAGE CHANGE
   Update logo/name if settings
   change from another page/tab
===================================================== */

window.addEventListener(
    "storage",
    function () {

        loadShopUI();

    }
);


/* =====================================================
   GLOBAL FUNCTIONS
===================================================== */

window.enterPin =
    enterPin;

window.deletePin =
    deletePin;

window.loginWithPin =
    loginWithPin;

window.checkLogin =
    checkLogin;

window.requireLogin =
    requireLogin;

window.logout =
    logout;

window.resetLogin =
    resetLogin;

window.goBack =
    goBack;


function goBack() {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.href = "dashboard.html";
  }
}


/* =====================================================
   END OF APP.JS
===================================================== */