export function openPayU(data) {
  if (
    ![
      "https://secure.payu.in/_payment",
      "https://test.payu.in/_payment",
    ].includes(data?.payuUrl)
  )
    throw Error("Invalid checkout destination. Contact the administrator.");
  const form = document.createElement("form");
  form.method = "POST";
  form.action = data.payuUrl;
  for (const [name, value] of Object.entries(data)) {
    if (name === "payuUrl") continue;
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = String(value);
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
export const rupees = (paise) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
