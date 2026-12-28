#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;
int main() {
    int n,x,len=0,best=0;
    cin>>n;
    while(n--){ cin>>x;
    len=x?len+1:0;
    best=max(best,len);
    } cout<<best << '\n';
}
