const fs = require('fs');

function refactor(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes("require('express-async-handler')")) {
    content = "const asyncHandler = require('express-async-handler');\n" + content;
  }
  if (!content.includes("require('../utils/errors')")) {
    content = "const { BadRequestError, ForbiddenError, NotFoundError } = require('../utils/errors');\n" + content;
  }

  // Regex to match:
  // exports.fn = async (req, res) => {
  //   try {
  //     ...body...
  //   } catch (error) {
  //     ...catchBody...
  //   }
  // };
  const regex = /exports\.(\w+)\s*=\s*async\s*\(([^)]+)\)\s*=>\s*\{\s*const\s*t\s*=\s*await\s*sequelize\.transaction\(\);\s*try\s*\{([\s\S]*?)\}\s*catch\s*\(error\)\s*\{([\s\S]*?)\}\s*\};/g;

  content = content.replace(regex, (match, fnName, args, body, catchBody) => {
    return `exports.${fnName} = asyncHandler(async (${args}) => {
  const t = await sequelize.transaction();
  try {${body}} catch (error) {
    await t.rollback();
    throw error;
  }
});`;
  });

  const regex2 = /exports\.(\w+)\s*=\s*async\s*\(([^)]+)\)\s*=>\s*\{\s*try\s*\{([\s\S]*?)\}\s*catch\s*\(error\)\s*\{([\s\S]*?)\}\s*\};/g;

  content = content.replace(regex2, (match, fnName, args, body, catchBody) => {
    return `exports.${fnName} = asyncHandler(async (${args}) => {${body}});`;
  });

  // Now replace manually status 400 with throws.
  content = content.replace(/res\.status\((.*?)\)\.json\(\{\s*error:\s*(.*?)\s*\}\);/g, (match, status, msg) => {
    if (status === '404') return `throw new NotFoundError(${msg});`;
    if (status === '403') return `throw new ForbiddenError(${msg});`;
    return `throw new BadRequestError(${msg});`;
  });

  // Replace await t.rollback(); followed by throw error; -> already done correctly
  
  fs.writeFileSync(filePath, content);
}

refactor('./src/controllers/billing.controller.js');
refactor('./src/controllers/jobcard.controller.js');
