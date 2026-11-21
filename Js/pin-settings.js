"use strict";

/* =====================================================
   JR POS
   PIN SETTINGS.JS
   CORRECTED FINAL VERSION
===================================================== */

const PIN_SETTINGS_KEY = "jrPinSettings";


/* =====================================================
   DEFAULT SETTINGS
===================================================== */

const DEFAULT_PIN_SETTINGS = {
    enabled: false,
    pin: ""
};


/* =====================================================
   GET SETTINGS
===================================================== */

function getPinSettings() {

    try {

        const saved =
            localStorage.getItem(PIN_SETTINGS_KEY);

        if (!saved) {

            return {
                ...DEFAULT_PIN_SETTINGS
            };

        }

        const parsed =
            JSON.parse(saved);

        return {
            ...DEFAULT_PIN_SETTINGS,
            ...parsed
        };

    } catch (error) {

        console.error(
            "PIN settings error:",
            error
        );

        return {
            ...DEFAULT_PIN_SETTINGS
        };
    }
}


/* =====================================================
   SAVE SETTINGS
===================================================== */

function savePinSettings(settings) {

    try {

        localStorage.setItem(
            PIN_SETTINGS_KEY,
            JSON.stringify(settings)
        );

        return true;

    } catch (error) {

        console.error(
            "Unable to save PIN:",
            error
        );

        return false;
    }
}


/* =====================================================
   VALIDATE PIN
===================================================== */

function isValidPin(pin) {

    return /^\d{4,6}$/.test(pin);

}


/* =====================================================
   UPDATE UI
===================================================== */

function updateUI() {

    const settings =
        getPinSettings();

    const hasPin =
        JRPin.has(settings);

    const enabled =
        hasPin &&
        settings.enabled === true;


    const pinToggle =
        document.getElementById("pinToggle");

    const pinStatus =
        document.getElementById("pinStatus");

    const pinStatusText =
        document.getElementById("pinStatusText");

    const pinStatusIcon =
        document.getElementById("pinStatusIcon");

    const setPinSection =
        document.getElementById("setPinSection");

    const changePinSection =
        document.getElementById("changePinSection");

    const removePinSection =
        document.getElementById("removePinSection");


    if (pinToggle) {

        pinToggle.checked =
            enabled;

    }


    if (pinStatus) {

        pinStatus.textContent =
            enabled
                ? "Enabled"
                : "Disabled";

    }


    if (pinStatusText) {

        pinStatusText.textContent =
            enabled
                ? "Your app is protected with a security PIN."
                : "Protect your app with a security PIN.";

    }


    if (pinStatusIcon) {

        pinStatusIcon.textContent =
            enabled
                ? "lock"
                : "lock_open";

    }


    /* =========================
       NO PIN
    ========================== */

    if (!hasPin) {

        if (setPinSection) {

            setPinSection.style.display =
                "block";

        }

        if (changePinSection) {

            changePinSection.style.display =
                "none";

        }

        if (removePinSection) {

            removePinSection.style.display =
                "none";

        }

        return;
    }


    /* =========================
       PIN EXISTS
    ========================== */

    if (setPinSection) {

        setPinSection.style.display =
            "none";

    }

    if (changePinSection) {

        changePinSection.style.display =
            "block";

    }

    if (removePinSection) {

        removePinSection.style.display =
            "block";

    }
}


/* =====================================================
   SAVE NEW PIN
===================================================== */

function handleSavePin(event) {

    /* IMPORTANT:
       Stop default button/form action
    */

    if (event) {

        event.preventDefault();

    }


    const pinInput =
        document.getElementById("pinInput");

    const confirmPinInput =
        document.getElementById(
            "confirmPinInput"
        );

    const pinError =
        document.getElementById("pinError");


    const pin =
        pinInput
            ? pinInput.value.trim()
            : "";


    const confirmPin =
        confirmPinInput
            ? confirmPinInput.value.trim()
            : "";


    /* =========================
       CLEAR ERROR
    ========================== */

    if (pinError) {

        pinError.textContent = "";

    }


    /* =========================
       VALIDATE PIN
    ========================== */

    if (!isValidPin(pin)) {

        if (pinError) {

            pinError.textContent =
                "PIN must be 4-6 digits.";

        }

        return;

    }


    /* =========================
       CONFIRM PIN
    ========================== */

    if (pin !== confirmPin) {

        if (pinError) {

            pinError.textContent =
                "PINs do not match.";

        }

        return;

    }


    /* =========================
       SAVE
    ========================== */

    const settings = {

        enabled: true,

        ...JRPin.make(pin)

    };


    const saved =
        savePinSettings(settings);


    if (!saved) {

        if (pinError) {

            pinError.textContent =
                "Unable to save PIN.";

        }

        return;

    }


    /* =========================
       SUCCESS
    ========================== */

    alert(
    "PIN set successfully."
);

setTimeout(function() {
    window.location.href = "../index.html";
}, 300);

if (pinInput) {
    pinInput.value = "";
}


    /* =========================
       CLEAR INPUTS
    ========================== */

    if (pinInput) {

        pinInput.value = "";

    }


    if (confirmPinInput) {

        confirmPinInput.value = "";

    }


    /* =========================
       UPDATE UI
    ========================== */

    updateUI();

}


/* =====================================================
   CHANGE PIN
===================================================== */

function handleChangePin(event) {

    if (event) {

        event.preventDefault();

    }


    const settings =
        getPinSettings();


    const currentPinInput =
        document.getElementById(
            "currentPinInput"
        );

    const newPinInput =
        document.getElementById(
            "newPinInput"
        );

    const confirmNewPinInput =
        document.getElementById(
            "confirmNewPinInput"
        );

    const changePinError =
        document.getElementById(
            "changePinError"
        );


    const currentPin =
        currentPinInput
            ? currentPinInput.value.trim()
            : "";


    const newPin =
        newPinInput
            ? newPinInput.value.trim()
            : "";


    const confirmNewPin =
        confirmNewPinInput
            ? confirmNewPinInput.value.trim()
            : "";


    if (changePinError) {

        changePinError.textContent = "";

    }


    if (
        !JRPin.verify(currentPin, settings)
    ) {

        if (changePinError) {

            changePinError.textContent =
                "Current PIN is incorrect.";

        }

        return;
    }


    if (!isValidPin(newPin)) {

        if (changePinError) {

            changePinError.textContent =
                "New PIN must be 4-6 digits.";

        }

        return;
    }


    if (newPin !== confirmNewPin) {

        if (changePinError) {

            changePinError.textContent =
                "New PINs do not match.";

        }

        return;
    }


    if (newPin === currentPin) {

        if (changePinError) {

            changePinError.textContent =
                "New PIN must be different.";

        }

        return;
    }


    Object.assign(
        settings,
        JRPin.make(newPin)
    );

    settings.enabled =
        true;


    if (!savePinSettings(settings)) {

        if (changePinError) {

            changePinError.textContent =
                "Unable to change PIN.";

        }

        return;
    }


    alert(
        "PIN changed successfully."
    );


    if (currentPinInput) {

        currentPinInput.value = "";

    }

    if (newPinInput) {

        newPinInput.value = "";

    }

    if (confirmNewPinInput) {

        confirmNewPinInput.value = "";

    }


    updateUI();
}


/* =====================================================
   ENABLE / DISABLE PIN
===================================================== */

function handlePinToggle(event) {

    if (event) {

        event.preventDefault();

    }


    const settings =
        getPinSettings();


    if (!JRPin.has(settings)) {

        const pinToggle =
            document.getElementById(
                "pinToggle"
            );

        if (pinToggle) {

            pinToggle.checked = false;

        }

        alert(
            "Please set a PIN first."
        );

        return;
    }


    const pinToggle =
        document.getElementById(
            "pinToggle"
        );


    settings.enabled =
        pinToggle
            ? pinToggle.checked
            : false;


    savePinSettings(settings);

    updateUI();
}


/* =====================================================
   REMOVE / DISABLE PIN
===================================================== */

function handleRemovePin(event) {

    if (event) {

        event.preventDefault();

    }


    const settings =
        getPinSettings();


    if (!JRPin.has(settings)) {

        return;

    }


    const confirmRemove =
        confirm(
            "Are you sure you want to disable PIN protection?"
        );


    if (!confirmRemove) {

        updateUI();

        return;

    }


    settings.enabled =
        false;


    savePinSettings(settings);


    alert(
        "PIN protection disabled."
    );


    updateUI();
}


/* =====================================================
   SHOW / HIDE PIN
===================================================== */

function setupVisibilityToggle(
    button,
    input
) {

    if (!button || !input) {

        return;

    }


    button.addEventListener(
        "click",
        function (event) {

            event.preventDefault();

            const isPassword =
                input.type === "password";


            input.type =
                isPassword
                    ? "text"
                    : "password";


            const icon =
                button.querySelector(
                    ".material-icons"
                );


            if (icon) {

                icon.textContent =
                    isPassword
                        ? "visibility_off"
                        : "visibility";

            }

        }
    );
}


/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener(
    "DOMContentLoaded",
    function () {

        const savePinBtn =
            document.getElementById(
                "savePinBtn"
            );

        const changePinBtn =
            document.getElementById(
                "changePinBtn"
            );

        const pinToggle =
            document.getElementById(
                "pinToggle"
            );

        const removePinBtn =
            document.getElementById(
                "removePinBtn"
            );

        const togglePin =
            document.getElementById(
                "togglePin"
            );

        const toggleConfirmPin =
            document.getElementById(
                "toggleConfirmPin"
            );


        /* =========================
           SAVE PIN
        ========================== */

        if (savePinBtn) {

            savePinBtn.addEventListener(
                "click",
                handleSavePin
            );

        }


        /* =========================
           CHANGE PIN
        ========================== */

        if (changePinBtn) {

            changePinBtn.addEventListener(
                "click",
                handleChangePin
            );

        }


        /* =========================
           TOGGLE
        ========================== */

        if (pinToggle) {

            pinToggle.addEventListener(
                "change",
                handlePinToggle
            );

        }


        /* =========================
           REMOVE
        ========================== */

        if (removePinBtn) {

            removePinBtn.addEventListener(
                "click",
                handleRemovePin
            );

        }


        /* =========================
           VISIBILITY
        ========================== */

        setupVisibilityToggle(
            togglePin,
            document.getElementById(
                "pinInput"
            )
        );


        setupVisibilityToggle(
            toggleConfirmPin,
            document.getElementById(
                "confirmPinInput"
            )
        );


        /* =========================
           UPDATE UI
        ========================== */

        updateUI();

    }
);


/* =====================================================
   END
===================================================== */