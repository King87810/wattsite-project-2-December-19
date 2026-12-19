
const applianceContainer =
  document.getElementById("appliances");

let applianceCount = 0;

function addAppliance() {
  applianceCount++;

  const card = document.createElement("div");
  card.className = "appliance";

  card.innerHTML = `
    <h3>Appliance ${applianceCount}</h3>

    <div class="field">
      <label>Appliance name</label>
      <input type="text" class="name"
        placeholder="e.g. Fan">
    </div>

    <div class="appliance-grid">
      <div>
        <label>Power (Watts)</label>
        <input type="number" class="power"
          value="100" min="0">
      </div>

      <div>
        <label>Hours per day</label>
        <input type="number" class="hours"
          value="8" min="0" max="24" step="0.1">
      </div>
    </div>
  `;

  applianceContainer.appendChild(card);
}

function calculate() {
  const tariff = Number(
    document.getElementById("tariff").value
  );

  if (!Number.isFinite(tariff) || tariff < 0) {
    alert("Enter a valid electricity tariff.");
    return;
  }

  const cards = document.querySelectorAll(".appliance");

  let totalEnergy = 0;
  let breakdown = "";

  if (cards.length === 0) {
    alert("Add at least one appliance.");
    return;
  }

  for (const card of cards) {
    const name =
      card.querySelector(".name").value.trim() ||
      "Unnamed appliance";

    const power =
      Number(card.querySelector(".power").value);

    const hours =
      Number(card.querySelector(".hours").value);

    if (
      !Number.isFinite(power) ||
      !Number.isFinite(hours) ||
      power < 0 ||
      hours < 0 ||
      hours > 24
    ) {
      alert("Check your appliance power and hours.");
      return;
    }

    // Daily energy = Watts × hours / 1000
    const dailyEnergy = (power * hours) / 1000;

    // Estimate monthly usage using 30 days
    const monthlyEnergy = dailyEnergy * 30;

    totalEnergy += monthlyEnergy;

    breakdown += `
      <p><strong>${name}</strong>:
      ${monthlyEnergy.toFixed(2)} kWh/month</p>
    `;
  }

  const totalCost = totalEnergy * tariff;

  document.getElementById("totalEnergy").textContent =
    totalEnergy.toFixed(2) + " kWh";

  document.getElementById("totalCost").textContent =
    "Rs " + totalCost.toFixed(2);

  document.getElementById("results").innerHTML = `
    <h3>Your energy report</h3>
    <p>Monthly consumption:
    <strong>${totalEnergy.toFixed(2)} kWh</strong></p>

    <p>Daily average:
    ${(totalEnergy / 30).toFixed(2)} kWh</p>

    <p>Estimated monthly cost:
    <strong>Rs ${totalCost.toFixed(2)}</strong></p>

    <hr>
    <h4>Appliance breakdown</h4>
    ${breakdown}
  `;
}

// Start with two example appliances
addAppliance();
addAppliance();

document.getElementById("addBtn")
  .addEventListener("click", addAppliance);

document.getElementById("calculateBtn")
  .addEventListener("click", calculate);
  
