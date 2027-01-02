# The formula language

A scan path is two formulas, one for X and one for Y. Each gives one scan point's
position, in pixels, from five numbers. Formulas travel inside patches, so this is the
whole language: anything not described here is refused, and nothing in it can do more than
arithmetic. `src/lib/formula.ts` is the web version. Any other version (the native core)
follows this page and passes `scripts/fixtures/formula-cases.json`.

Every formula is also a JavaScript expression with the same value.

## Grammar

```
formula  = choice [ ";" ] ;
choice   = or [ "?" choice ":" choice ] ;
or       = and   { "||" and } ;
and      = equal { "&&" equal } ;
equal    = order { ( "==" | "===" | "!=" | "!==" ) order } ;
order    = sum   { ( "<" | ">" | "<=" | ">=" ) sum } ;
sum      = term  { ( "+" | "-" ) term } ;
term     = signed { ( "*" | "/" | "%" ) signed } ;
signed   = prefixed | power ;
prefixed = ( "-" | "+" | "!" ) ( prefixed | single ) ;
power    = single [ "**" signed ] ;
single   = number | variable | constant | call | "(" choice ")" ;
variable = "t" | "i" | "n" | "w" | "h" ;
constant = "Math" "." constant-name ;
call     = "Math" "." function-name "(" [ choice { "," choice } ] ")" ;
number   = ( whole [ "." { digit } ] | "." digit { digit } )
           [ ( "e" | "E" ) [ "+" | "-" ] digit { digit } ] ;
whole    = "0" | nonzero { digit } ;
```

- **Reading the text.** The longest sign wins: `--` and `++` are not two signs, and are
  refused. Space, tab, line ends and the no-break space (U+00A0) may stand between
  tokens. There are no comments. Names are case-sensitive.
- **A number** may not run straight into a letter, digit, `_`, `$` or `.`: `3t`, `010`,
  `0x10` and `1.2.3` are refused.
- **Order.** Operators in a row at one level are worked left to right; `**` is worked
  right to left. A sign can't stand directly in front of a power: `-2 ** 2` is refused,
  `(-2) ** 2` and `-(2 ** 2)` are fine.

## Values

| Variable | |
|---|---|
| `t` | scan time, seconds |
| `i` | this point, from 0 to `n` - 1 |
| `n` | how many points there are |
| `w`, `h` | the picture's width and height, pixels |

Every value is a 64-bit float (IEEE 754), and division by zero, infinity and NaN behave as
they do there.

- `%` keeps the sign of its left side (C's `fmod`): `-7 % 4` is -3.
- `**` is `Math.pow`. Both follow JavaScript, not C, in one case: 1 or -1 to an infinite
  power, and 1 to the power NaN, are NaN.
- Comparisons and `!` give 1 for yes and 0 for no. `===` is the same as `==`, and `!==` as
  `!=`. NaN equals nothing, itself included.
- In a test, 0 and NaN are no, everything else is yes.
- `a && b` is `a` if `a` is no, otherwise `b`. `a || b` is `a` if `a` is yes, otherwise
  `b`. These and `? :` work out only the side they need.
- **The whole formula must be a number, not a yes or no.** Yes-or-no parts are
  comparisons, `!`, and any `&&`, `||` or `? :` with a yes-or-no part as one of its two
  results. (The test before a `?` doesn't count.) Arithmetic on one makes a number:
  `i < 3` is refused, `(i < 3) * w` is fine.

## Limits

- At most **2000** characters (UTF-16 units).
- At most **100** levels of nesting. One level is added inside brackets, inside each
  value given to a function, after each `-`, `+` or `!` in front of a value, to the right
  of `**`, and in each of the two results of `? :`.

There are no loops, so the work a formula takes goes with its length.

## Functions

Angles are in radians. Values are worked out left to right. The last bits of `sin`, `pow`
and the like may differ between machines, so agreement is to 1 part in 10^12.

| | |
|---|---|
| `Math.sin(x)` | |
| `Math.cos(x)` | |
| `Math.tan(x)` | |
| `Math.asin(x)` | |
| `Math.acos(x)` | |
| `Math.atan(x)` | |
| `Math.atan2(y, x)` | angle of the point (x, y) |
| `Math.sinh(x)` | |
| `Math.cosh(x)` | |
| `Math.tanh(x)` | |
| `Math.asinh(x)` | |
| `Math.acosh(x)` | |
| `Math.atanh(x)` | |
| `Math.exp(x)` | |
| `Math.expm1(x)` | e^x - 1 |
| `Math.log(x)` | natural logarithm |
| `Math.log1p(x)` | logarithm of 1 + x |
| `Math.log2(x)` | |
| `Math.log10(x)` | |
| `Math.sqrt(x)` | |
| `Math.cbrt(x)` | cube root |
| `Math.pow(x, y)` | |
| `Math.hypot(x, …)` | square root of the sum of squares |
| `Math.abs(x)` | |
| `Math.sign(x)` | -1, 0 or 1 |
| `Math.floor(x)` | |
| `Math.ceil(x)` | |
| `Math.round(x)` | halves go up: 2.5 is 3, -2.5 is -2, and -0.5 is -0 |
| `Math.trunc(x)` | towards zero |
| `Math.min(x, …)` | NaN if any value is |
| `Math.max(x, …)` | NaN if any value is |
| `Math.random()` | from 0 up to, not including, 1; new on every call |

`x, …` is one value or more.

## Constants

| | |
|---|---|
| `Math.PI` | 3.141592653589793 |
| `Math.E` | 2.718281828459045 |
| `Math.SQRT2` | 1.4142135623730951 |
| `Math.SQRT1_2` | 0.7071067811865476 |
| `Math.LN2` | 0.6931471805599453 |
| `Math.LN10` | 2.302585092994046 |
| `Math.LOG2E` | 1.4426950408889634 |
| `Math.LOG10E` | 0.4342944819032518 |

## After parsing

What happens when a formula parses but gives no usable position (`w/0`) is the scanner's
business, not the language's: see `src/lib/scanFormula.ts`.
