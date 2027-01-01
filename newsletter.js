// Newsletter signup: sends the form to Brevo without loading Brevo's own script,
// then opens the "check your email" page. Without JavaScript the form still posts.
(() => {
  const forms = document.querySelectorAll("form.newsletter-form");
  if (!forms.length || !window.fetch || !window.FormData) return;

  const GENERIC_ERROR = "Κάτι πήγε στραβά. Δοκίμασε ξανά σε λίγο.";
  const INVALID_EMAIL = "Η διεύθυνση email δεν φαίνεται σωστή.";
  const CHECK_PAGE = "./newsletter-check.html";

  forms.forEach((form) => {
    const field = form.querySelector(".newsletter-field");
    const email = form.querySelector('input[name="EMAIL"]');
    const trap = form.querySelector('input[name="email_address_check"]');
    const button = form.querySelector('button[type="submit"]');
    const status = document.createElement("p");
    status.className = "newsletter-message";
    status.setAttribute("role", "status");
    field.after(status);

    const finish = (message) => {
      status.textContent = message;
      button.disabled = false;
      form.removeAttribute("aria-busy");
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!email.checkValidity()) {
        email.reportValidity();
        return;
      }
      if (trap && trap.value) return;

      button.disabled = true;
      form.setAttribute("aria-busy", "true");
      status.textContent = "Μια στιγμή…";

      try {
        const response = await fetch(`${form.action}?isAjax=1`, { method: "POST", body: new FormData(form) });
        const data = await response.json();
        if (response.ok && data && data.success) {
          window.location.assign(CHECK_PAGE);
          return;
        }
        finish(data && data.errors ? INVALID_EMAIL : GENERIC_ERROR);
      } catch (error) {
        finish(GENERIC_ERROR);
      }
    });
  });
})();
