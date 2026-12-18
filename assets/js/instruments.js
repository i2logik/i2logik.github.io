const resistance = document.querySelector("#resistance");

resistance.onchange = () => {
  const names = ["Black", "Brown", "Red", "Orange", "Yellow", "Green", "Blue", "Violet"];
  const colours = ["#111", "#743619", "#bc2522", "#ef7227", "#ffe01a", "#267044", "#124e97", "#754095"];
  const value = resistance.value;
  const digits = [value[0], value[1], value.length - 2];
  document.querySelectorAll(".resistor .bands rect").forEach((band, i) => {
    band.setAttribute("fill", colours[digits[i]]);
  });
  document.querySelector("#bands").textContent = digits.map(digit => names[digit]).join(" · ") + " · Gold (±5%)";
};
resistance.onchange();
