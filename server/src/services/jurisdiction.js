// Location options for recording professional review, not rules inferred from a postcode.
const regions = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];
function jurisdictionReview(input) {
  const states = input?.regions;
  const source = typeof input?.source === "string" ? input.source.trim() : "";
  const assessment =
    typeof input?.assessment === "string" ? input.assessment.trim() : "";
  if (
    !Array.isArray(states) ||
    !states.length ||
    states.length > regions.length ||
    new Set(states).size !== states.length ||
    !states.every((s) => regions.includes(s)) ||
    source.length < 10 ||
    source.length > 600 ||
    assessment.length < 20 ||
    assessment.length > 1500
  )
    throw Object.assign(
      new Error(
        "Record applicable states or union territories, the current sources checked and your jurisdiction, deadline and service assessment.",
      ),
      { status: 400 },
    );
  return { regions: states, source, assessment };
}
module.exports = { regions, jurisdictionReview };
