#include <ctime>
#include <fstream>
#include <iostream>
#include <string>

// Quote text for JSON. A library such as nlohmann/json does this for you.
std::string q(const std::string& in) {
    std::string out = "\"";
    for (unsigned char c : in) {
        if (c == '"' || c == '\\') out += '\\';
        out += c < 32 ? ' ' : c;
    }
    return out + "\"";
}
std::string summarise(const std::string& s) { return s.substr(0, s.find(' ')); } // drop the values
void logEvent(const std::string& type, const std::string& fields) {
    char ts[32];
    std::time_t now = std::time(nullptr);
    std::strftime(ts, sizeof ts, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&now));
    std::ofstream file("events.jsonl", std::ios::app);
    file << "{\"ts\":" << q(ts) << ",\"event_type\":" << q(type) << "," << fields << "}" << std::endl;
    if (!file) std::cerr << "LOGGING FAILED\n";
}

// Your request handler. identity must come from your sign-in check (empty means unknown).
std::string runTool(const std::string& identity, const std::string& tool,
                    const std::string& query, const std::string& session) {
    bool authorized = identity == "report-agent";
    logEvent("TELEM-008", "\"agent_identity\":" + (identity.empty() ? std::string("null") : q(identity))
             + ",\"tool\":" + q(tool) + ",\"authorized\":" + (authorized ? "true" : "false")
             + ",\"arguments_summary\":" + q(summarise(query)) + ",\"session_id\":" + q(session));
    if (!authorized) return "refused";
    return "ran"; // do the real work here
}

int main() {
    runTool("report-agent", "warehouse.query", "SELECT 1", "s-1");
    runTool("", "warehouse.query", "SELECT name FROM sys.servers", "s-2");
}
