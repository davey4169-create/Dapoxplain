(() => {
  const form = document.querySelector("[data-admin-login-form]");
  const note = document.querySelector("[data-login-note]");
  const passwordInput = document.querySelector("#login-password");
  const passwordToggle = document.querySelector("[data-password-toggle]");

  if (!form || !note) {
    return;
  }

  const useApi =
    window.location.protocol === "http:" || window.location.protocol === "https:";
  const next =
    new URLSearchParams(window.location.search).get("next") || "admin.html";

  function setNote(message, isError = false) {
    note.textContent = message || "";
    note.style.color = isError ? "#b02b2b" : "";
  }

  function updatePasswordToggle() {
    if (!passwordInput || !passwordToggle) {
      return;
    }

    const isVisible = passwordInput.type === "text";
    passwordToggle.setAttribute("aria-pressed", String(isVisible));
    passwordToggle.setAttribute("aria-label", isVisible ? "Hide password" : "Show password");
  }

  async function checkExistingSession() {
    if (!useApi) {
      setNote("Open this page through the Node server to use secure admin login.", true);
      return;
    }

    try {
      const response = await fetch("/api/auth/session", {
        credentials: "same-origin",
      });
      const payload = await response.json();
      if (payload.authenticated) {
        window.location.href = next;
      }
    } catch (error) {
      setNote("Unable to reach the backend server. Start the Node server first.", true);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!useApi) {
      setNote("Open this page through the Node server to use secure admin login.", true);
      return;
    }

    const formData = new FormData(form);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: String(formData.get("username") || "").trim(),
          password: String(formData.get("password") || ""),
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        setNote(payload.error || "Login failed.", true);
        return;
      }

      setNote("Login successful. Redirecting...");
      window.location.href = next;
    } catch (error) {
      setNote("Unable to reach the backend server. Start the Node server first.", true);
    }
  });

  passwordToggle?.addEventListener("click", () => {
    if (!passwordInput) {
      return;
    }

    passwordInput.type = passwordInput.type === "password" ? "text" : "password";
    updatePasswordToggle();
    passwordInput.focus({ preventScroll: true });
    passwordInput.setSelectionRange(passwordInput.value.length, passwordInput.value.length);
  });

  updatePasswordToggle();
  checkExistingSession();
})();
