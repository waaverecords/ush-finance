// @ts-check

/** @type {import('@oxlint/plugins').Plugin} */
export default {
    meta: {
        name: 'finance-app',
    },
    rules: {

        'eol-last': {
            meta: {
                type: 'layout',
                docs: { description: 'Require a final newline in every nonempty file.' },
                fixable: 'whitespace',
                schema: [],
            },
            create: context => ({
                Program(node) {
                    const { text } = context.sourceCode;
                    if (!text || text.endsWith('\n')) return;
                    const eol = text.includes('\r\n') ? '\r\n' : '\n';
                    context.report({
                        node,
                        loc: context.sourceCode.getLocFromIndex(text.length),
                        message: 'End the file with a newline.',
                        fix: fixer => fixer.insertTextAfterRange([text.length, text.length], eol),
                    });
                },
            }),
        },

        'trailing-comma': {
            meta: {
                type: 'layout',
                docs: { description: 'Require a trailing comma in nonempty multiline object and array literals.' },
                fixable: 'code',
                schema: [],
            },
            create: context => {
                /** @param {import('@oxlint/plugins').ESTree.ObjectExpression | import('@oxlint/plugins').ESTree.ArrayExpression} node */
                function check(node) {
                    if (node.loc.start.line === node.loc.end.line) return;
                    if (node.type === 'ObjectExpression' ? !node.properties.length : !node.elements.length) return;
                    const last = context.sourceCode.getLastToken(node, 1);
                    if (!last || last.value === ',') return;
                    context.report({
                        node,
                        loc: last.loc,
                        message: 'Add a trailing comma after the last property or array element.',
                        fix: fixer => fixer.insertTextAfter(last, ','),
                    });
                }
                return {
                    ObjectExpression: check,
                    ArrayExpression: check,
                };
            },
        },

        'object-properties': {
            meta: {
                type: 'layout',
                docs: { description: 'Put members of multi-property objects, TypeScript object types and interfaces on separate lines.' },
                fixable: 'whitespace',
                schema: [],
            },
            create: context => {
                const { text } = context.sourceCode;
                const eol = text.includes('\r\n') ? '\r\n' : '\n';

                /** @param {Extract<import('@oxlint/plugins').ESTree.Node, { type: 'ObjectExpression' | 'TSTypeLiteral' | 'TSInterfaceBody' }>} node */
                function check(node) {
                    const members = node.type === 'ObjectExpression' ? node.properties
                        : node.type === 'TSTypeLiteral' ? node.members : node.body;
                    if (members.length < 2) return;
                    const [start, end] = node.range;
                    const indent = text.slice(text.lastIndexOf('\n', start) + 1, start).match(/^[ \t]*/)?.[0] ?? '';
                    const positions = [...members.map(member => member.range[0]), end - 1];
                    /** @type {Array<{ from: number, position: number, replacement: string }>} */
                    const changes = [];
                    for (const position of positions) {
                        let from = position;
                        while (text[from - 1] === ' ' || text[from - 1] === '\t') from--;
                        const padding = position === end - 1 ? indent : indent + '    ';
                        const replacement = (text[from - 1] === '\n' ? '' : eol) + padding;
                        if (text.slice(from, position) !== replacement) changes.push({
                            from,
                            position,
                            replacement,
                        });
                    }
                    if (!changes.length) return;
                    context.report({
                        node,
                        message: 'Put each object property and the closing brace on separate lines.',
                        fix: fixer => changes.map(({ from, position, replacement }) =>
                            fixer.replaceTextRange([from, position], replacement)),
                    });
                }
                return {
                    ObjectExpression: check,
                    TSTypeLiteral: check,
                    TSInterfaceBody: check,
                };
            },
        },
        
        'jsx-props': {
            meta: {
                type: 'layout',
                docs: { description: 'Keep one JSX prop inline. For multiple props, put each prop and the closing bracket on separate lines.' },
                fixable: 'whitespace',
                schema: [],
            },
            create: context => ({
                JSXOpeningElement(node) {
                    const { attributes, name, typeArguments, selfClosing, range } = node, text = context.sourceCode.text;
                    if (!attributes.length) return;
                    const indent = text.slice(text.lastIndexOf('\n', range[0]) + 1).split(/[^ \t]/)[0], eol = text.includes('\r\n') ? '\r\n' : '\n';
                    const many = attributes.length > 1, before = many ? `${eol}${indent}    ` : ' ', last = many ? eol + indent : selfClosing ? ' ' : '';
                    const starts = [...attributes.map(({ range }) => range[0]), range[1] - (selfClosing ? 2 : 1)];
                    const wrong = [typeArguments ?? name, ...attributes]
                        .map(({ range }, index) => ({
                            start: range[1],
                            end: starts[index],
                            want: index < attributes.length ? before : last,
                        }))
                        .filter(({ start, end, want }) => text.slice(start, end) !== want);
                    if (wrong.length) context.report({
                        node,
                        message: many ? 'Put each prop, and the closing bracket, on its own line.' : 'Keep a single prop on the same line as its tag.',
                        fix: fixer => wrong.some(({ start, end }) => text.slice(start, end).trim()) ? null : wrong.map(({ start, end, want }) => fixer.replaceTextRange([start, end], want)),
                    });
                },
            }),
        },
    },
};
