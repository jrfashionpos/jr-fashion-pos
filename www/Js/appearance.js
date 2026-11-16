/* =====================================================
   JR FASHION POS
   APPEARANCE.JS
   FINAL VERSION

   Features:
   ✔ Light Mode
   ✔ Dark Mode
   ✔ LocalStorage
   ✔ Theme persists across pages
===================================================== */

"use strict";


/* =====================================================
   STORAGE KEY
===================================================== */

const APPEARANCE_KEY =
    "jrAppearance";


/* =====================================================
   PAGE LOAD
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {
        
        applySavedTheme();
        
        updateThemeButtons();
        
    }
);


/* =====================================================
   GET SAVED THEME
===================================================== */

function getSavedTheme() {
    
    const saved =
        localStorage.getItem(
            APPEARANCE_KEY
        );
    
    
    if (
        saved === "dark" ||
        saved === "light"
    ) {
        
        return saved;
        
    }
    
    
    return "light";
    
}


/* =====================================================
   APPLY SAVED THEME
===================================================== */

function applySavedTheme() {
    
    const theme =
        getSavedTheme();
    
    
    applyTheme(
        theme
    );
    
}


/* =====================================================
   APPLY THEME
===================================================== */

function applyTheme(
    theme
) {
    
    if (
        theme === "dark"
    ) {
        
        document.body.classList.add(
            "dark-mode"
        );
        
    }
    
    else {
        
        document.body.classList.remove(
            "dark-mode"
        );
        
    }
    
}


/* =====================================================
   SET THEME
===================================================== */

function setTheme(
    theme
) {
    
    if (
        theme !== "light" &&
        theme !== "dark"
    ) {
        
        return;
        
    }
    
    
    /* Save */
    
    localStorage.setItem(
        APPEARANCE_KEY,
        theme
    );
    
    
    /* Apply */
    
    applyTheme(
        theme
    );
    
    
    /* Update buttons */
    
    updateThemeButtons();
    
}


/* =====================================================
   UPDATE THEME BUTTONS
===================================================== */

function updateThemeButtons() {
    
    const theme =
        getSavedTheme();
    
    
    const lightBtn =
        document.getElementById(
            "lightModeBtn"
        );
    
    
    const darkBtn =
        document.getElementById(
            "darkModeBtn"
        );
    
    
    if (lightBtn) {
        
        lightBtn.classList.toggle(
            "active",
            theme === "light"
        );
        
    }
    
    
    if (darkBtn) {
        
        darkBtn.classList.toggle(
            "active",
            theme === "dark"
        );
        
    }
    
}


/* =====================================================
   GLOBAL THEME HELPER
=====================================================

   Other JR POS pages can use:

       applyGlobalTheme();

   to apply the saved theme.
===================================================== */

function applyGlobalTheme() {
    
    const theme =
        getSavedTheme();
    
    
    if (
        theme === "dark"
    ) {
        
        document.body.classList.add(
            "dark-mode"
        );
        
    }
    
    else {
        
        document.body.classList.remove(
            "dark-mode"
        );
        
    }
    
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
   END
===================================================== */