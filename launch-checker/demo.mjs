export function demo(fixed=false){
  const page=(title,body)=>`<!doctype html>
<html lang="en"><head>
<title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="A pocket guide to quiet island walks.">
<link rel="canonical" href="https://example.invalid/${title==="Day walks"?"walks/":""}">
</head><body><h1>${title}</h1>
${body}
</body></html>`;
  const files=new Map([
    ["index.html",page("Island notes",'<a href="/walks/">Day walks</a>')],
    ["walks/index.html",page("Day walks",'<a href="/">Home</a>\n<img src="/bay.svg" alt="Bay trail map">\n<label for="q">Find a walk</label><input id="q">')],
    ["bay.svg",'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><path d="M0 70L40 15L100 50" stroke="blue" fill="none"/></svg>'],
    ["robots.txt","User-agent: *\nAllow: /\n"],
    ["sitemap.xml",'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.invalid/</loc></url><url><loc>https://example.invalid/walks/</loc></url></urlset>']
  ]);
  if(!fixed){
    files.set("index.html",files.get("index.html").replace("</head>",'<meta name="robots" content="noindex"></head>').replace('href="/walks/"','href="/trails/"'));
    files.set("walks/index.html",files.get("walks/index.html").replace(' alt="Bay trail map"','').replace('for="q"','for="query"').replace('name="description"','name="other"'));
    files.set("robots.txt","User-agent: *\nDisallow: /\n");
  }
  return files;
}
