// Country profiles are now part of the Country results page: send old links (profile.html?c=GHA) there.
location.replace("country.html" + location.search + location.hash);
