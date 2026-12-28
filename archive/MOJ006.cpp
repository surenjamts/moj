#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;
int main() {
    int n;
    cin>>n;
    vector<int>a(n);
    for(int &x:a)cin>>x;
    sort(a.begin(),a.end());
    int best=1000000000;
    for(int i=1;i<n;i++) best=min(best,a[i]-a[i-1]);
    cout<<best << '\n';
}
