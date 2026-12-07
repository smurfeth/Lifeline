export function checkPasswordRules(password) {
  const value = String(password || '');
  return {
    hasMinLength: value.length >= 8,
    hasUppercase: /[A-Z]/.test(value),
    hasNumberAndSymbol: /\d/.test(value) && /[^A-Za-z0-9]/.test(value)
  };
}

export function isPasswordCompliant(password) {
  return Object.values(checkPasswordRules(password)).every(Boolean);
}

export function wirePasswordRuleFeedback(input, ruleList) {
  if (!input || !ruleList) return;

  const ruleItems = Array.from(ruleList.querySelectorAll('[data-password-rule]'));
  const updateRuleFeedback = () => {
    const hasValue = Boolean(input.value);
    const rules = checkPasswordRules(input.value);

    ruleItems.forEach((item) => {
      const passed = rules[item.dataset.passwordRule];
      item.classList.toggle('valid', hasValue && passed);
      item.classList.toggle('invalid', hasValue && !passed);

      const icon = item.querySelector('.rule-icon');
      if (icon) {
        icon.textContent = !hasValue
          ? 'radio_button_unchecked'
          : passed
            ? 'check_circle'
            : 'cancel';
      }
    });
  };

  input.addEventListener('input', updateRuleFeedback);
  updateRuleFeedback();
  return updateRuleFeedback;
}
