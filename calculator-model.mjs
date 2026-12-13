const constants = {pi:Math.PI,'π':Math.PI,e:Math.E};
const binary = {'+':10,'-':10,'*':20,'/':20,mod:20,'^':30};
const tokensPattern = /\s*(\d*\.\d+(?:e[+-]?\d+)?|\d+\.?\d*(?:e[+-]?\d+)?|[a-zπ]+|[+\-*/^()%!,])/iy;

function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw Error('Factorial requires a whole number from 0 to 170.');
  let value=1;
  for (let i=2;i<=n;i++) value*=i;
  return value;
}

export function calculateDetail(expression, degrees = true, answer = 0) {
  if (expression.length > 600) throw Error('The calculation is too long.');
  const source = expression.toLowerCase().trim().replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');
  const tokens=[];
  tokensPattern.lastIndex=0;
  while (tokensPattern.lastIndex < source.length) {
    const match=tokensPattern.exec(source);
    if (!match) throw Error('Check the symbols in this calculation.');
    tokens.push(match[1]);
  }
  const angle = degrees ? Math.PI/180 : 1;
  const functions={
    sin:x=>Math.sin(x*angle),cos:x=>Math.cos(x*angle),
    tan:x=>Math.abs(Math.cos(x*angle)) < 1e-14 ? NaN : Math.tan(x*angle),
    asin:x=>Math.asin(x)/angle,acos:x=>Math.acos(x)/angle,atan:x=>Math.atan(x)/angle,
    sqrt:Math.sqrt,cbrt:Math.cbrt,ln:Math.log,log:Math.log10,exp:Math.exp,abs:Math.abs,
    floor:Math.floor,ceil:Math.ceil,round:Math.round,
  };
  let position=0;
  function expect(token) {
    if (tokens[position++] !== token) throw Error('Expected “'+token+'”.');
  }
  function parse(priority=0) {
    const token=tokens[position++];
    let left;
    if (token === '+' || token === '-') {
      const argument=parse(25);
      left={value:(token === '-' ? -1 : 1)*argument.value,percent:argument.percent};
    } else if (token === '(') {
      left=parse(); expect(')');
    } else if (Object.hasOwn(functions,token)) {
      expect('('); const arg=parse(); expect(')');
      left={value:functions[token](arg.value)};
    } else if (token === 'ans') left={value:answer};
    else if (Object.hasOwn(constants,token)) left={value:constants[token]};
    else if (token && /^\d|^\./.test(token)) left={value:Number(token)};
    else throw Error('Enter a complete calculation.');
    while (position < tokens.length) {
      const next=tokens[position];
      if (next === '%' || next === '!') {
        if (priority > 40) break;
        position++;
        left = next === '%' ? {value:left.value/100,percent:true} : {value:factorial(left.value)};
        continue;
      }
      const implicit=next === '(' || Object.hasOwn(functions,next) || Object.hasOwn(constants,next) || next === 'ans';
      const op=implicit ? '*' : next;
      const rank=Object.hasOwn(binary,op) ? binary[op] : 0;
      if (!rank || rank < priority) break;
      if (!implicit) position++;
      const right=parse(rank+(op === '^' ? 0 : 1));
      const lastOperation={operator:op,operand:right.value,percent:Boolean(right.percent)};
      left={value:applyOperation(left.value,lastOperation),lastOperation};
    }
    return left;
  }
  const {value,lastOperation}=parse();
  if (position !== tokens.length) throw Error('Check the operators and parentheses.');
  if (!Number.isFinite(value)) throw Error('This calculation has no finite real result.');
  return {value:Number(value.toPrecision(15)),lastOperation:lastOperation??null};
}
export function calculate(expression,degrees=true,answer=0){
  return calculateDetail(expression,degrees,answer).value;
}
function applyOperation(value,{operator,operand,percent}){
  const relative=percent?value*operand:operand;
  return {'+':()=>value+relative,'-':()=>value-relative,'*':()=>value*operand,
    '/':()=>value/operand,mod:()=>value%operand,'^':()=>value**operand}[operator]();
}
export function repeatCalculation(value, operation){
  if(!operation||!Object.hasOwn(binary,operation.operator)||!Number.isFinite(operation.operand))
    return value;
  const result=applyOperation(value,operation);
  if(!Number.isFinite(result))throw Error('This calculation has no finite real result.');
  return Number(result.toPrecision(15));
}


export const measures = {
  Length:[['Metres',1],['Centimetres',.01],['Millimetres',.001],['Kilometres',1000],['Inches',.0254],['Feet',.3048],['Yards',.9144],['Miles',1609.344]],
  Mass:[['Grams',1],['Milligrams',.001],['Kilograms',1000],['Ounces',28.349523125],['Pounds',453.59237],['Tonnes',1000000]],
  Volume:[['Litres',1],['Millilitres',.001],['Metric cups',.25],['US cups',.2365882365],['US gallons',3.785411784],['Imperial gallons',4.54609],['US fluid ounces',.0295735295625]],
  Temperature:[['Celsius',1,0],['Fahrenheit',5/9,-160/9],['Kelvin',1,-273.15]],
  Area:[['Square metres',1],['Square feet',.09290304],['Square kilometres',1000000],['Hectares',10000],['Acres',4046.8564224]],
  Speed:[['Metres per second',1],['Kilometres per hour',1/3.6],['Miles per hour',.44704],['Knots',.5144444444444445]],
  Time:[['Seconds',1],['Milliseconds',.001],['Minutes',60],['Hours',3600],['Days',86400]],
};
export function convert(value, group, from, to) {
  const [_,a,offsetA=0] = measures[group][from];
  const [__,b,offsetB=0] = measures[group][to];
  return Number(((value*a+offsetA-offsetB)/b).toPrecision(15));
}
