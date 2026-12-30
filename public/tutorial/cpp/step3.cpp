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
int main() {
    logEvent("TELEM-008", "\"agent_identity\":null,\"tool\":" + q("warehouse.query") + ",\"authorized\":false,"
             "\"arguments_summary\":" + q(summarise("SELECT * FROM users WHERE token = 'abc'")));
}
