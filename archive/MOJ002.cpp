#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;
int main() {
    int n;
    cin>>n;
    vector<int>d(n);
    for(int &x:d)cin>>x;
    cout<<*max_element(d.begin(),d.end())-*min_element(d.begin(),d.end()) << '\n';
}
