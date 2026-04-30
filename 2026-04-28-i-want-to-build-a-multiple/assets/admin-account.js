(() => {
  const useApi =
    window.location.protocol === "http:" || window.location.protocol === "https:";
  const nextLoginTarget = encodeURIComponent("admin.html");

  const accountStatus = document.querySelector("[data-account-status]");
  const usernameNodes = [...document.querySelectorAll("[data-account-username]")];
  const emailNodes = [...document.querySelectorAll("[data-account-email]")];
  const readonlyCurrentEmail = document.querySelector("#account-email-address");
  const passwordForm = document.querySelector("[data-password-request-form]");
  const emailForm = document.querySelector("[data-email-request-form]");
  const passwordNote = document.querySelector("[data-password-note]");
  const emailNote = document.querySelector("[data-email-note]");
  const passwordPreview = document.querySelector("[data-password-preview]");
  const emailPreview = document.querySelector("[data-email-preview]");
  const passwordRequestButton = document.querySelector("[data-request-password-change]");
  const emailRequestButton = document.querySelector("[data-request-email-change]");
  const passwordToggleButtons = [...document.querySelectorAll("[data-password-toggle]")];

  if (
    !accountStatus ||
    !passwordForm ||
    !emailForm ||
    !passwordNote ||
    !emailNote ||
    !readonlyCurrentEmail ||
    !passwordRequestButton ||
    !emailRequestButton
  ) {
    return;
  }

  let account = {
    username: "admin",
    email: "davidadebiodun4169@gmail.com",
  };

  function setNote(node, message, isError = false) {
    node.textContent = message || "";
    node.classList.toggle("is-error", isError);
  }

  function setAccountStatus(message, isError = false) {
    setNote(accountStatus, message, isError);
  }

  function hidePreviewLink(link) {
    if (!link) {
      return;
    }

    link.hidden = true;
    link.href = "#";
  }

  function showPreviewLink(link, delivery) {
    if (!link || !delivery?.previewUrl) {
      hidePreviewLink(link);
      return;
    }

    link.hidden = false;
    link.href = delivery.previewUrl;
  }

  function maskEmail(email) {
    const value = String(email || "").trim();
    const [local, domain] = value.split("@");
    if (!local || !domain) {
      return value || "your admin email";
    }

    const prefix = local.slice(0, 2);
    return `${prefix}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
  }

  function describeDelivery(delivery) {
    if (!delivery) {
      return "";
    }

    if (delivery.mode === "smtp") {
      return `A verification email was sent to ${maskEmail(delivery.recipient)}.`;
    }

    if (delivery.mode === "preview") {
      return `SMTP is not configured yet, so a local email preview was saved for ${maskEmail(
        delivery.recipient
      )}.`;
    }

    return "";
  }

  function applyAccount(user) {
    account = {
      username: String(user?.username || account.username || "admin"),
      email: String(user?.email || account.email || "").trim(),
    };

    usernameNodes.forEach((node) => {
      node.textContent = account.username;
    });

    emailNodes.forEach((node) => {
      node.textContent = account.email;
    });

    readonlyCurrentEmail.value = account.email;
  }

  async function apiRequest(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await response.json() : null;

    if (response.status === 401) {
      window.location.href = `admin-login.html?next=${nextLoginTarget}`;
      throw new Error("Authentication required.");
    }

    if (!response.ok) {
      throw new Error(payload?.error || `Request failed with status ${response.status}.`);
    }

    return payload;
  }

  async function loadAccount() {
    const payload = await apiRequest("/api/admin/account");
    applyAccount(payload.user);
    setAccountStatus(
      `Signed in as ${payload.user.username}. Verification email: ${payload.user.email}.`
    );
  }

  function updatePasswordToggle(button) {
    const targetId = button.dataset.passwordTarget;
    const input = targetId ? document.getElementById(targetId) : null;
    if (!input) {
      return;
    }

    const isVisible = input.type === "text";
    button.setAttribute("aria-pressed", String(isVisible));
    button.setAttribute("aria-label", isVisible ? "Hide password" : "Show password");
  }

  function setupPasswordToggles() {
    passwordToggleButtons.forEach((button) => {
      updatePasswordToggle(button);
      button.addEventListener("click", () => {
        const targetId = button.dataset.passwordTarget;
        const input = targetId ? document.getElementById(targetId) : null;
        if (!input) {
          return;
        }

        input.type = input.type === "password" ? "text" : "password";
        updatePasswordToggle(button);
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      });
    });
  }

  function validatePasswordForm() {
    const currentPassword = String(passwordForm.elements.currentPassword.value || "");
    const newPassword = String(passwordForm.elements.newPassword.value || "");
    const confirmPassword = String(passwordForm.elements.confirmPassword.value || "");

    if (!currentPassword || !newPassword || !confirmPassword) {
      throw new Error("Fill in your current password and the new password fields first.");
    }

    if (newPassword.length < 8) {
      throw new Error("Use at least 8 characters for the new password.");
    }

    if (newPassword !== confirmPassword) {
      throw new Error("The new password and confirmation do not match.");
    }

    return {
      currentPassword,
      newPassword,
      confirmPassword,
    };
  }

  function validateEmailForm() {
    const currentPassword = String(emailForm.elements.currentPassword.value || "");
    const newEmail = String(emailForm.elements.newEmail.value || "").trim().toLowerCase();

    if (!currentPassword || !newEmail) {
      throw new Error("Enter the current password and the new email address first.");
    }

    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(newEmail)) {
      throw new Error("Enter a valid email address.");
    }

    if (newEmail === String(account.email || "").trim().toLowerCase()) {
      throw new Error("The new email must be different from the current admin email.");
    }

    return {
      currentPassword,
      newEmail,
    };
  }

  passwordRequestButton.addEventListener("click", async () => {
    try {
      const payload = validatePasswordForm();
      const response = await apiRequest("/api/admin/account/change-password/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      showPreviewLink(passwordPreview, response.delivery);
      setNote(
        passwordNote,
        response.message || describeDelivery(response.delivery) || "Verification email prepared."
      );
      setAccountStatus("Password verification requested successfully.");
    } catch (error) {
      hidePreviewLink(passwordPreview);
      setNote(passwordNote, error.message || "Unable to request password verification.", true);
    }
  });

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const payload = validatePasswordForm();
      const verificationCode = String(passwordForm.elements.verificationCode.value || "").trim();

      if (!verificationCode) {
        throw new Error("Enter the 6-digit verification code from the email.");
      }

      const response = await apiRequest("/api/admin/account/change-password/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          verificationCode,
        }),
      });

      passwordForm.reset();
      passwordToggleButtons.forEach(updatePasswordToggle);
      hidePreviewLink(passwordPreview);
      setNote(passwordNote, response.message || "Your password has been updated.");
      setAccountStatus("Password updated successfully.");
    } catch (error) {
      setNote(passwordNote, error.message || "Unable to verify the password change.", true);
    }
  });

  emailRequestButton.addEventListener("click", async () => {
    try {
      const payload = validateEmailForm();
      const response = await apiRequest("/api/admin/account/change-email/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      showPreviewLink(emailPreview, response.delivery);
      setNote(
        emailNote,
        response.message || describeDelivery(response.delivery) || "Verification email prepared."
      );
      setAccountStatus("Email verification requested successfully.");
    } catch (error) {
      hidePreviewLink(emailPreview);
      setNote(emailNote, error.message || "Unable to request email verification.", true);
    }
  });

  emailForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const payload = validateEmailForm();
      const verificationCode = String(emailForm.elements.verificationCode.value || "").trim();

      if (!verificationCode) {
        throw new Error("Enter the 6-digit verification code from the email.");
      }

      const response = await apiRequest("/api/admin/account/change-email/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          verificationCode,
        }),
      });

      applyAccount(response.user);
      emailForm.reset();
      readonlyCurrentEmail.value = account.email;
      passwordToggleButtons.forEach(updatePasswordToggle);
      hidePreviewLink(emailPreview);
      setNote(emailNote, response.message || "The admin email has been updated.");
      setAccountStatus(`Verification email updated to ${account.email}.`);
    } catch (error) {
      setNote(emailNote, error.message || "Unable to verify the email change.", true);
    }
  });

  async function init() {
    setupPasswordToggles();

    if (!useApi) {
      setAccountStatus(
        "Open the dashboard through the Node server to use secure email verification and account settings.",
        true
      );
      return;
    }

    try {
      await loadAccount();
    } catch (error) {
      setAccountStatus(error.message || "Unable to load the admin account.", true);
    }
  }

  init();
})();
