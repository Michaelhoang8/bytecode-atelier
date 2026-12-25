export const EXAMPLES = [
  {
    id: 'sum',
    name: 'Add the even numbers',
    file: 'even-sum.atelier',
    source: `// Sum the even integers below twelve.
let limit: i32 = 12;
let cursor: i32 = 0;
let total: i32 = 0;

while (cursor < limit) {
  if (cursor % 2 == 0) {
    total = total + cursor;
  }
  cursor = cursor + 1;
}

print total;
print total == 30;
`,
  },
  {
    id: 'scope',
    name: 'Names inside { }',
    file: 'scope.atelier',
    source: `let amount: i32 = 7;
let available: bool = true;

if (available) {
  let amount: i32 = 21;
  print amount;
} else {
  print 0;
}

print amount;
print available && (amount > 0);
`,
  },
  {
    id: 'wrap',
    name: 'Very big numbers',
    file: 'boundaries.atelier',
    source: `// Signed i32 arithmetic wraps, except division traps.
let largest: i32 = 2147483647;
print largest + 1;
print -7 / 3;
print -7 % 3;
print -2147483648 % -1;
`,
  },
  {
    id: 'short',
    name: 'And, or',
    file: 'short-circuit.atelier',
    source: `// Neither hidden divide is executed.
print false && (1 / 0 == 0);
print true || (1 / 0 == 0);

let enabled: bool = true;
print enabled && (3 < 4);
`,
  },
  {
    id: 'fault',
    name: 'Dividing by zero',
    file: 'fault.atelier',
    source: `let denominator: i32 = 0;
print 41;
print 12 / denominator;
print 99;
`,
  },
  {
    id: 'fuel',
    name: 'A loop that never ends',
    file: 'fuel.atelier',
    source: `let counter: i32 = 0;
while (true) {
  counter = counter + 1;
}
print counter;
`,
  },
];
